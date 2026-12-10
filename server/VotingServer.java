import com.sun.net.httpserver.Headers;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/**
 * BallotLive — Servidor Java 17 sem dependências externas.
 * Inclui arquivos estáticos, API REST, SSE em tempo real, persistência JSON,
 * autenticação por senha (PBKDF2-HMAC-SHA256) e controle de acesso baseado em papéis (RBAC).
 */
public class VotingServer {

    private static final int DEFAULT_PORT = 8080;
    private static final String ID_CHARS = "abcdefghjkmnpqrstuvwxyz23456789";
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final int PBKDF2_ITERATIONS = 120_000;
    private static final int PBKDF2_KEY_LEN = 256;
    private static final long SESSION_TTL_MS = 7L * 24 * 60 * 60 * 1000; // 7 dias
    private static final String SESSION_COOKIE = "ballotlive_session";

    private final Path publicDir;
    private final Path dataFile;
    private final Path usersFile;
    private final Map<String, Poll> polls = new LinkedHashMap<>();
    private final Map<String, User> users = new LinkedHashMap<>();
    private final Map<String, Session> sessions = new ConcurrentHashMap<>();
    private final List<SseClient> sseClients = new CopyOnWriteArrayList<>();

    static class SseClient {
        final OutputStream out;
        final String sessionToken;

        SseClient(OutputStream out, String sessionToken) {
            this.out = out;
            this.sessionToken = sessionToken;
        }
    }

    enum Role {
        ADMIN,
        MODERATOR,
        VOTER;

        static Role fromString(String value) {
            if (value == null) return null;
            try {
                return Role.valueOf(value.trim().toUpperCase(Locale.ROOT));
            } catch (IllegalArgumentException e) {
                return null;
            }
        }
    }

    static class User {
        String id;
        String username;
        String name;
        Role role;
        String passwordHash; // saltBase64:hashBase64
        boolean active;
        boolean mustChangePassword;
        long createdAt;
    }

    static class Session {
        String token;
        String userId;
        long expiresAt;

        Session(String token, String userId, long expiresAt) {
            this.token = token;
            this.userId = userId;
            this.expiresAt = expiresAt;
        }
    }

    static class Option {
        String id;
        String text;
        int votes;

        Option(String id, String text, int votes) {
            this.id = id;
            this.text = text;
            this.votes = votes;
        }
    }

    static class Poll {
        String id;
        String title;
        String description;
        boolean multipleChoice;
        boolean allowMultipleVotes;
        boolean secretBallot;
        boolean restrictedVoting;
        boolean privatePoll;
        boolean closed;
        long createdAt;
        String createdBy;     // userId do criador
        String createdByName; // nome exibido do criador
        List<Option> options = new ArrayList<>();
        // userId -> lista de optionIds (usado apenas quando secretBallot == false)
        Map<String, List<String>> voterChoices = new LinkedHashMap<>();
        // Conjunto ordenado de userIds que já participaram em votação secreta (sem vínculo com as opções escolhidas)
        Set<String> secretVoters = new TreeSet<>();
        // Conjunto ordenado de userIds autorizados a votar quando restrictedVoting == true
        Set<String> allowedVoterIds = new TreeSet<>();

        int getVoterCount() {
            return secretBallot ? secretVoters.size() : voterChoices.size();
        }
    }

    public VotingServer(Path baseDir) {
        this.publicDir = baseDir.resolve("public").toAbsolutePath().normalize();
        String envDataDir = System.getenv("DATA_DIR");
        Path dataDir = (envDataDir != null && !envDataDir.isBlank())
                ? Paths.get(envDataDir.trim()).toAbsolutePath().normalize()
                : baseDir.resolve("data").toAbsolutePath().normalize();
        this.dataFile = dataDir.resolve("polls.json");
        this.usersFile = dataDir.resolve("users.json");
        loadUsers();
        loadPolls();
    }

    public static void main(String[] args) throws IOException {
        int port = DEFAULT_PORT;
        String envPort = System.getenv("PORT");
        if (envPort != null && !envPort.isBlank()) {
            try {
                port = Integer.parseInt(envPort.trim());
            } catch (NumberFormatException ignored) {}
        }
        if (args.length > 0) {
            try {
                port = Integer.parseInt(args[0].trim());
            } catch (NumberFormatException ignored) {}
        }

        Path baseDir = Paths.get("").toAbsolutePath().normalize();
        if (!Files.isDirectory(baseDir.resolve("public"))) {
            if (baseDir.getParent() != null && Files.isDirectory(baseDir.getParent().resolve("public"))) {
                baseDir = baseDir.getParent();
            }
        }

        VotingServer app = new VotingServer(baseDir);
        app.start(port);
    }

    public void start(int port) throws IOException {
        HttpServer server = HttpServer.create(new InetSocketAddress("0.0.0.0", port), 0);
        server.setExecutor(Executors.newCachedThreadPool());

        server.createContext("/api/events", this::handleSse);
        server.createContext("/api/auth", this::handleAuthApi);
        server.createContext("/api/users", this::handleUsersApi);
        server.createContext("/api/reports", this::handleReportsApi);
        server.createContext("/api/polls", this::handlePollsApi);
        server.createContext("/api/health", this::handleHealth);
        server.createContext("/", this::handleStatic);

        ScheduledExecutorService scheduler = Executors.newSingleThreadScheduledExecutor(r -> {
            Thread t = new Thread(r, "sse-heartbeat");
            t.setDaemon(true);
            return t;
        });
        scheduler.scheduleAtFixedRate(this::sendHeartbeat, 20, 20, TimeUnit.SECONDS);

        server.start();
        System.out.println("BallotLive server running at http://localhost:" + port);
        System.out.println("Serving static files from: " + publicDir);
        System.out.println("Persisting polls to: " + dataFile);
        System.out.println("Persisting users to: " + usersFile);
    }

    // =========================================================================
    // Autenticação & Sessões
    // =========================================================================

    private User getAuthenticatedUser(HttpExchange ex) {
        return resolveUserByToken(extractSessionToken(ex));
    }

    private User resolveUserByToken(String token) {
        if (token == null || token.isEmpty()) return null;
        Session session = sessions.get(token);
        if (session == null) return null;
        if (session.expiresAt < Instant.now().toEpochMilli()) {
            sessions.remove(token);
            return null;
        }
        synchronized (this) {
            User user = users.get(session.userId);
            if (user == null || !user.active) {
                sessions.remove(token);
                return null;
            }
            return user;
        }
    }

    private String extractSessionToken(HttpExchange ex) {
        String authHeader = ex.getRequestHeaders().getFirst("Authorization");
        if (authHeader != null && authHeader.regionMatches(true, 0, "Bearer ", 0, 7)) {
            return authHeader.substring(7).trim();
        }
        List<String> cookieHeaders = ex.getRequestHeaders().get("Cookie");
        if (cookieHeaders != null) {
            for (String header : cookieHeaders) {
                String[] parts = header.split(";");
                for (String part : parts) {
                    String trimmed = part.trim();
                    if (trimmed.startsWith(SESSION_COOKIE + "=")) {
                        return trimmed.substring((SESSION_COOKIE + "=").length()).trim();
                    }
                }
            }
        }
        return null;
    }

    private Session createSession(User user) {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        Session session = new Session(token, user.id, Instant.now().toEpochMilli() + SESSION_TTL_MS);
        sessions.put(token, session);
        return session;
    }

    private boolean isSecureRequest(HttpExchange ex) {
        String forceSecure = System.getenv("COOKIE_SECURE");
        if ("true".equalsIgnoreCase(forceSecure) || "1".equals(forceSecure)) {
            return true;
        }
        String xfProto = ex.getRequestHeaders().getFirst("X-Forwarded-Proto");
        if (xfProto != null && xfProto.toLowerCase(Locale.ROOT).startsWith("https")) {
            return true;
        }
        String forwarded = ex.getRequestHeaders().getFirst("Forwarded");
        return forwarded != null && forwarded.toLowerCase(Locale.ROOT).contains("proto=https");
    }

    private void setSessionCookie(HttpExchange ex, String token, long maxAgeSeconds) {
        StringBuilder cookie = new StringBuilder();
        cookie.append(SESSION_COOKIE).append('=').append(token)
                .append("; Path=/; HttpOnly; SameSite=Lax; Max-Age=").append(maxAgeSeconds);
        if (isSecureRequest(ex)) {
            cookie.append("; Secure");
        }
        ex.getResponseHeaders().add("Set-Cookie", cookie.toString());
    }

    private void revokeUserSessions(String userId) {
        sessions.entrySet().removeIf(entry -> userId.equals(entry.getValue().userId));
    }

    private void revokeOtherUserSessions(String userId, String keepToken) {
        sessions.entrySet().removeIf(entry ->
                userId.equals(entry.getValue().userId) && !entry.getKey().equals(keepToken));
    }

    private boolean canCreatePoll(User user) {
        return user != null && user.active && !user.mustChangePassword
                && (user.role == Role.ADMIN || user.role == Role.MODERATOR);
    }

    private boolean canManagePoll(User user, Poll poll) {
        if (user == null || !user.active || user.mustChangePassword || poll == null) return false;
        if (user.role == Role.ADMIN) return true;
        return user.role == Role.MODERATOR && user.id.equals(poll.createdBy);
    }

    private boolean canManageUsers(User user) {
        return user != null && user.active && !user.mustChangePassword && user.role == Role.ADMIN;
    }

    private boolean canViewPoll(User user, Poll poll) {
        if (poll == null) return false;
        if (!poll.privatePoll) return true;
        if (user == null || !user.active || user.mustChangePassword) return false;
        if (user.role == Role.ADMIN || user.role == Role.MODERATOR) return true;
        if (user.id.equals(poll.createdBy)) return true;
        return poll.allowedVoterIds.contains(user.id);
    }

    private boolean canUserVoteInPoll(User user, Poll poll) {
        if (user == null || !user.active || user.mustChangePassword || poll == null) return false;
        if (!canViewPoll(user, poll)) return false;
        if (!poll.restrictedVoting) return true;
        return poll.allowedVoterIds.contains(user.id);
    }

    private void handleAuthApi(HttpExchange ex) throws IOException {
        addCorsHeaders(ex);
        String method = ex.getRequestMethod().toUpperCase(Locale.ROOT);
        if ("OPTIONS".equals(method)) {
            ex.sendResponseHeaders(204, -1);
            ex.close();
            return;
        }

        String path = ex.getRequestURI().getPath();
        String suffix = path.equals("/api/auth") || path.equals("/api/auth/")
                ? ""
                : path.substring("/api/auth/".length());
        if (suffix.endsWith("/")) suffix = suffix.substring(0, suffix.length() - 1);

        try {
            if ("me".equals(suffix) && "GET".equals(method)) {
                User current = getAuthenticatedUser(ex);
                if (current == null) {
                    sendJson(ex, 200, "{\"authenticated\":false,\"user\":null}");
                } else {
                    sendJson(ex, 200, "{\"authenticated\":true,\"user\":" + userToJson(current) + "}");
                }
                return;
            }
            if ("login".equals(suffix) && "POST".equals(method)) {
                handleLogin(ex);
                return;
            }
            if ("register".equals(suffix) && "POST".equals(method)) {
                handleRegister(ex);
                return;
            }
            if ("change-password".equals(suffix) && "POST".equals(method)) {
                handleChangePassword(ex);
                return;
            }
            if ("logout".equals(suffix) && "POST".equals(method)) {
                String token = extractSessionToken(ex);
                if (token != null) sessions.remove(token);
                setSessionCookie(ex, "", 0);
                sendJson(ex, 200, "{\"ok\":true}");
                return;
            }
            sendError(ex, 404, "Endpoint de autentica\u00e7\u00e3o n\u00e3o encontrado");
        } catch (IllegalArgumentException e) {
            sendError(ex, 400, e.getMessage());
        } catch (Exception e) {
            e.printStackTrace();
            sendError(ex, 500, "Erro interno do servidor");
        }
    }

    @SuppressWarnings("unchecked")
    private synchronized void handleLogin(HttpExchange ex) throws IOException {
        Object parsed = Json.parse(readBody(ex));
        if (!(parsed instanceof Map)) {
            sendError(ex, 400, "Corpo JSON inv\u00e1lido");
            return;
        }
        Map<String, Object> data = (Map<String, Object>) parsed;
        String username = normalizeUsername(getString(data, "username", ""));
        String password = getString(data, "password", "");

        if (username.isEmpty() || password.isEmpty()) {
            sendError(ex, 400, "Informe usu\u00e1rio e senha");
            return;
        }

        User found = findUserByUsername(username);
        if (found == null || !verifyPassword(password, found.passwordHash)) {
            sendError(ex, 401, "Usu\u00e1rio ou senha inv\u00e1lidos");
            return;
        }
        if (!found.active) {
            sendError(ex, 403, "Esta conta est\u00e1 desativada. Procure um administrador.");
            return;
        }

        Session session = createSession(found);
        setSessionCookie(ex, session.token, SESSION_TTL_MS / 1000);
        sendJson(ex, 200, "{\"authenticated\":true,\"token\":" + Json.quote(session.token)
                + ",\"user\":" + userToJson(found) + "}");
    }

    @SuppressWarnings("unchecked")
    private synchronized void handleRegister(HttpExchange ex) throws IOException {
        Object parsed = Json.parse(readBody(ex));
        if (!(parsed instanceof Map)) {
            sendError(ex, 400, "Corpo JSON inv\u00e1lido");
            return;
        }
        Map<String, Object> data = (Map<String, Object>) parsed;
        String name = getString(data, "name", "").trim();
        String username = normalizeUsername(getString(data, "username", ""));
        String password = getString(data, "password", "");

        String validationError = validateNewUserFields(name, username, password);
        if (validationError != null) {
            sendError(ex, 400, validationError);
            return;
        }
        if (findUserByUsername(username) != null) {
            sendError(ex, 409, "Este nome de usu\u00e1rio j\u00e1 est\u00e1 em uso");
            return;
        }

        User user = createUserRecord(name, username, password, Role.VOTER, true, false);
        users.put(user.id, user);
        saveUsers();

        Session session = createSession(user);
        setSessionCookie(ex, session.token, SESSION_TTL_MS / 1000);
        sendJson(ex, 201, "{\"authenticated\":true,\"token\":" + Json.quote(session.token)
                + ",\"user\":" + userToJson(user) + "}");
    }

    @SuppressWarnings("unchecked")
    private synchronized void handleChangePassword(HttpExchange ex) throws IOException {
        User current = getAuthenticatedUser(ex);
        if (current == null) {
            sendError(ex, 401, "Fa\u00e7a login para alterar sua senha");
            return;
        }
        Object parsed = Json.parse(readBody(ex));
        if (!(parsed instanceof Map)) {
            sendError(ex, 400, "Corpo JSON inv\u00e1lido");
            return;
        }
        Map<String, Object> data = (Map<String, Object>) parsed;
        String currentPassword = getString(data, "currentPassword", "");
        String newPassword = getString(data, "newPassword", "");
        String confirmPassword = getString(data, "confirmPassword", "");

        if (currentPassword.isEmpty() || newPassword.isEmpty()) {
            sendError(ex, 400, "Informe a senha atual e a nova senha");
            return;
        }
        if (!verifyPassword(currentPassword, current.passwordHash)) {
            sendError(ex, 400, "A senha atual est\u00e1 incorreta");
            return;
        }
        if (newPassword.length() < 6 || newPassword.length() > 128) {
            sendError(ex, 400, "A nova senha deve ter entre 6 e 128 caracteres");
            return;
        }
        if (!confirmPassword.isEmpty() && !newPassword.equals(confirmPassword)) {
            sendError(ex, 400, "A confirma\u00e7\u00e3o da nova senha n\u00e3o confere");
            return;
        }
        if (verifyPassword(newPassword, current.passwordHash)) {
            sendError(ex, 400, "A nova senha deve ser diferente da senha atual");
            return;
        }

        current.passwordHash = hashPassword(newPassword);
        current.mustChangePassword = false;
        saveUsers();

        String currentToken = extractSessionToken(ex);
        revokeOtherUserSessions(current.id, currentToken);

        sendJson(ex, 200, "{\"ok\":true,\"user\":" + userToJson(current) + "}");
    }

    // =========================================================================
    // Gestão de Usuários e Permissões (Somente ADMIN)
    // =========================================================================

    private void handleUsersApi(HttpExchange ex) throws IOException {
        addCorsHeaders(ex);
        String method = ex.getRequestMethod().toUpperCase(Locale.ROOT);
        if ("OPTIONS".equals(method)) {
            ex.sendResponseHeaders(204, -1);
            ex.close();
            return;
        }

        User current = getAuthenticatedUser(ex);
        if (current == null) {
            sendError(ex, 401, "Fa\u00e7a login para acessar este recurso");
            return;
        }
        if (current.mustChangePassword) {
            sendError(ex, 403, "\u00c9 obrigat\u00f3rio alterar sua senha no primeiro acesso antes de continuar");
            return;
        }

        String path = ex.getRequestURI().getPath();
        String suffix = path.equals("/api/users") || path.equals("/api/users/")
                ? ""
                : path.substring("/api/users/".length());
        if (suffix.endsWith("/")) suffix = suffix.substring(0, suffix.length() - 1);

        // Endpoint seguro para ADMIN e MODERATOR selecionarem votantes autorizados
        if ("selectable".equals(suffix)) {
            if (!"GET".equals(method)) {
                sendError(ex, 405, "M\u00e9todo n\u00e3o permitido");
                return;
            }
            if (!canCreatePoll(current)) {
                sendError(ex, 403, "Acesso restrito a administradores e moderadores");
                return;
            }
            try {
                handleListSelectableUsers(ex);
            } catch (Exception e) {
                e.printStackTrace();
                sendError(ex, 500, "Erro interno do servidor");
            }
            return;
        }

        if (!canManageUsers(current)) {
            sendError(ex, 403, "Acesso restrito a administradores");
            return;
        }

        try {
            if (suffix.isEmpty()) {
                if ("GET".equals(method)) {
                    handleListUsers(ex);
                } else if ("POST".equals(method)) {
                    handleAdminCreateUser(ex);
                } else {
                    sendError(ex, 405, "M\u00e9todo n\u00e3o permitido");
                }
                return;
            }
            String targetId = suffix.split("/")[0];
            if ("PATCH".equals(method)) {
                handleAdminUpdateUser(ex, current, targetId);
            } else if ("DELETE".equals(method)) {
                handleAdminDeleteUser(ex, current, targetId);
            } else {
                sendError(ex, 405, "M\u00e9todo n\u00e3o permitido");
            }
        } catch (IllegalArgumentException e) {
            sendError(ex, 400, e.getMessage());
        } catch (Exception e) {
            e.printStackTrace();
            sendError(ex, 500, "Erro interno do servidor");
        }
    }

    private synchronized void handleListSelectableUsers(HttpExchange ex) throws IOException {
        List<User> list = new ArrayList<>(users.values());
        list.sort((a, b) -> {
            int activeCmp = Boolean.compare(b.active, a.active);
            if (activeCmp != 0) return activeCmp;
            return a.name.compareToIgnoreCase(b.name);
        });
        StringBuilder sb = new StringBuilder();
        sb.append("{\"users\":[");
        for (int i = 0; i < list.size(); i++) {
            User u = list.get(i);
            if (i > 0) sb.append(',');
            sb.append('{');
            sb.append("\"id\":").append(Json.quote(u.id)).append(',');
            sb.append("\"username\":").append(Json.quote(u.username)).append(',');
            sb.append("\"name\":").append(Json.quote(u.name)).append(',');
            sb.append("\"role\":").append(Json.quote(u.role.name())).append(',');
            sb.append("\"active\":").append(u.active);
            sb.append('}');
        }
        sb.append("]}");
        sendJson(ex, 200, sb.toString());
    }

    private synchronized void handleListUsers(HttpExchange ex) throws IOException {
        List<User> list = new ArrayList<>(users.values());
        list.sort((a, b) -> Long.compare(a.createdAt, b.createdAt));
        StringBuilder sb = new StringBuilder();
        sb.append("{\"users\":[");
        for (int i = 0; i < list.size(); i++) {
            if (i > 0) sb.append(',');
            sb.append(userToJson(list.get(i)));
        }
        sb.append("]}");
        sendJson(ex, 200, sb.toString());
    }

    @SuppressWarnings("unchecked")
    private synchronized void handleAdminCreateUser(HttpExchange ex) throws IOException {
        Object parsed = Json.parse(readBody(ex));
        if (!(parsed instanceof Map)) {
            sendError(ex, 400, "Corpo JSON inv\u00e1lido");
            return;
        }
        Map<String, Object> data = (Map<String, Object>) parsed;
        String name = getString(data, "name", "").trim();
        String username = normalizeUsername(getString(data, "username", ""));
        String password = getString(data, "password", "");
        Role role = Role.fromString(getString(data, "role", "VOTER"));

        String validationError = validateNewUserFields(name, username, password);
        if (validationError != null) {
            sendError(ex, 400, validationError);
            return;
        }
        if (role == null) {
            sendError(ex, 400, "Papel de acesso inv\u00e1lido");
            return;
        }
        if (findUserByUsername(username) != null) {
            sendError(ex, 409, "Este nome de usu\u00e1rio j\u00e1 est\u00e1 em uso");
            return;
        }

        boolean mustChangePassword = getBoolean(data, "mustChangePassword", true);

        User user = createUserRecord(name, username, password, role, true, mustChangePassword);
        users.put(user.id, user);
        saveUsers();
        sendJson(ex, 201, userToJson(user));
    }

    @SuppressWarnings("unchecked")
    private synchronized void handleAdminUpdateUser(HttpExchange ex, User actor, String targetId) throws IOException {
        User target = users.get(targetId);
        if (target == null) {
            sendError(ex, 404, "Usu\u00e1rio n\u00e3o encontrado");
            return;
        }
        Object parsed = Json.parse(readBody(ex));
        if (!(parsed instanceof Map)) {
            sendError(ex, 400, "Corpo JSON inv\u00e1lido");
            return;
        }
        Map<String, Object> data = (Map<String, Object>) parsed;

        Role nextRole = target.role;
        if (data.containsKey("role")) {
            Role parsedRole = Role.fromString(getString(data, "role", ""));
            if (parsedRole == null) {
                sendError(ex, 400, "Papel de acesso inv\u00e1lido");
                return;
            }
            nextRole = parsedRole;
        }

        boolean nextActive = data.containsKey("active")
                ? getBoolean(data, "active", target.active)
                : target.active;

        // Proteger o último administrador ativo
        if (target.role == Role.ADMIN && target.active && (nextRole != Role.ADMIN || !nextActive)) {
            if (countActiveAdmins() <= 1) {
                sendError(ex, 409, "N\u00e3o \u00e9 poss\u00edvel remover ou desativar o \u00faltimo administrador ativo");
                return;
            }
        }
        if (actor.id.equals(target.id) && !nextActive) {
            sendError(ex, 409, "Voc\u00ea n\u00e3o pode desativar sua pr\u00f3pria conta");
            return;
        }

        if (data.containsKey("name")) {
            String newName = getString(data, "name", "").trim();
            if (!newName.isEmpty() && newName.length() <= 80) {
                target.name = newName;
            }
        }

        if (data.containsKey("password")) {
            String newPass = getString(data, "password", "");
            if (newPass.length() < 6 || newPass.length() > 128) {
                sendError(ex, 400, "A nova senha deve ter entre 6 e 128 caracteres");
                return;
            }
            target.passwordHash = hashPassword(newPass);
            if (data.containsKey("mustChangePassword")) {
                target.mustChangePassword = getBoolean(data, "mustChangePassword", true);
            } else if (!actor.id.equals(target.id)) {
                target.mustChangePassword = true;
            }
            if (!actor.id.equals(target.id)) {
                revokeUserSessions(target.id);
            }
        } else if (data.containsKey("mustChangePassword")) {
            target.mustChangePassword = getBoolean(data, "mustChangePassword", target.mustChangePassword);
        }

        Role previousRole = target.role;
        target.role = nextRole;
        target.active = nextActive;
        if (!target.active) {
            revokeUserSessions(target.id);
        }

        saveUsers();
        if (previousRole != nextRole) {
            for (Poll p : polls.values()) {
                if (p.privatePoll) {
                    notifyUserPrivateVisibilityChange(target, p);
                }
            }
        }
        sendJson(ex, 200, userToJson(target));
    }

    private synchronized void handleAdminDeleteUser(HttpExchange ex, User actor, String targetId) throws IOException {
        User target = users.get(targetId);
        if (target == null) {
            sendError(ex, 404, "Usu\u00e1rio n\u00e3o encontrado");
            return;
        }
        if (actor.id.equals(target.id)) {
            sendError(ex, 409, "Voc\u00ea n\u00e3o pode excluir sua pr\u00f3pria conta");
            return;
        }
        if (target.role == Role.ADMIN && target.active && countActiveAdmins() <= 1) {
            sendError(ex, 409, "N\u00e3o \u00e9 poss\u00edvel excluir o \u00faltimo administrador ativo");
            return;
        }
        users.remove(targetId);
        revokeUserSessions(targetId);
        saveUsers();
        boolean pollsChanged = false;
        for (Poll poll : polls.values()) {
            if (poll.allowedVoterIds.remove(targetId)) {
                pollsChanged = true;
                broadcastPollEvent("poll_voters_updated", poll);
            }
        }
        if (pollsChanged) {
            savePolls();
        }
        sendJson(ex, 200, "{\"deleted\":true,\"id\":" + Json.quote(targetId) + "}");
    }

    private int countActiveAdmins() {
        int count = 0;
        for (User u : users.values()) {
            if (u.role == Role.ADMIN && u.active) count++;
        }
        return count;
    }

    private User findUserByUsername(String normalizedUsername) {
        for (User u : users.values()) {
            if (u.username.equalsIgnoreCase(normalizedUsername)) {
                return u;
            }
        }
        return null;
    }

    private static String normalizeUsername(String raw) {
        return raw == null ? "" : raw.trim().toLowerCase(Locale.ROOT);
    }

    private static String validateNewUserFields(String name, String username, String password) {
        if (name.length() < 2 || name.length() > 80) {
            return "O nome deve ter entre 2 e 80 caracteres";
        }
        if (!username.matches("^[a-z0-9._-]{3,32}$")) {
            return "O usu\u00e1rio deve ter 3 a 32 caracteres (letras min\u00fasculas, n\u00fameros, ., _ ou -)";
        }
        if (password.length() < 6 || password.length() > 128) {
            return "A senha deve ter entre 6 e 128 caracteres";
        }
        return null;
    }

    private User createUserRecord(String name, String username, String rawPassword, Role role,
                                  boolean active, boolean mustChangePassword) {
        User u = new User();
        u.id = "usr_" + generateId(7);
        while (users.containsKey(u.id)) {
            u.id = "usr_" + generateId(7);
        }
        u.name = name;
        u.username = normalizeUsername(username);
        u.role = role;
        u.passwordHash = hashPassword(rawPassword);
        u.active = active;
        u.mustChangePassword = mustChangePassword;
        u.createdAt = Instant.now().toEpochMilli();
        return u;
    }

    private static String hashPassword(String password) {
        try {
            byte[] salt = new byte[16];
            RANDOM.nextBytes(salt);
            PBEKeySpec spec = new PBEKeySpec(password.toCharArray(), salt, PBKDF2_ITERATIONS, PBKDF2_KEY_LEN);
            SecretKeyFactory skf = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256");
            byte[] hash = skf.generateSecret(spec).getEncoded();
            spec.clearPassword();
            return Base64.getEncoder().encodeToString(salt) + ":" + Base64.getEncoder().encodeToString(hash);
        } catch (Exception e) {
            throw new RuntimeException("Falha ao gerar hash de senha", e);
        }
    }

    private static boolean verifyPassword(String password, String stored) {
        if (password == null || stored == null) return false;
        String[] parts = stored.split(":");
        if (parts.length != 2) return false;
        try {
            byte[] salt = Base64.getDecoder().decode(parts[0]);
            byte[] expected = Base64.getDecoder().decode(parts[1]);
            PBEKeySpec spec = new PBEKeySpec(password.toCharArray(), salt, PBKDF2_ITERATIONS, expected.length * 8);
            SecretKeyFactory skf = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256");
            byte[] actual = skf.generateSecret(spec).getEncoded();
            spec.clearPassword();
            return MessageDigest.isEqual(expected, actual);
        } catch (Exception e) {
            return false;
        }
    }

    private String userToJson(User u) {
        boolean ready = u.active && !u.mustChangePassword;
        boolean canCreate = u.role == Role.ADMIN || u.role == Role.MODERATOR;
        boolean canManageAll = u.role == Role.ADMIN;
        boolean canUsers = u.role == Role.ADMIN;
        StringBuilder sb = new StringBuilder();
        sb.append('{');
        sb.append("\"id\":").append(Json.quote(u.id)).append(',');
        sb.append("\"username\":").append(Json.quote(u.username)).append(',');
        sb.append("\"name\":").append(Json.quote(u.name)).append(',');
        sb.append("\"role\":").append(Json.quote(u.role.name())).append(',');
        sb.append("\"active\":").append(u.active).append(',');
        sb.append("\"mustChangePassword\":").append(u.mustChangePassword).append(',');
        sb.append("\"createdAt\":").append(u.createdAt).append(',');
        sb.append("\"permissions\":{");
        sb.append("\"canVote\":").append(ready).append(',');
        sb.append("\"canCreatePoll\":").append(ready && canCreate).append(',');
        sb.append("\"canManageAnyPoll\":").append(ready && canManageAll).append(',');
        sb.append("\"canManageUsers\":").append(ready && canUsers);
        sb.append("}}");
        return sb.toString();
    }

    // =========================================================================
    // Health & SSE
    // =========================================================================

    private void handleHealth(HttpExchange ex) throws IOException {
        addCorsHeaders(ex);
        if ("OPTIONS".equalsIgnoreCase(ex.getRequestMethod())) {
            ex.sendResponseHeaders(204, -1);
            ex.close();
            return;
        }
        sendJson(ex, 200, "{\"status\":\"ok\",\"polls\":" + polls.size() + ",\"users\":" + users.size() + "}");
    }

    private void handleSse(HttpExchange ex) throws IOException {
        addCorsHeaders(ex);
        if (!"GET".equalsIgnoreCase(ex.getRequestMethod())) {
            ex.sendResponseHeaders(405, -1);
            ex.close();
            return;
        }
        Headers headers = ex.getResponseHeaders();
        headers.set("Content-Type", "text/event-stream; charset=utf-8");
        headers.set("Cache-Control", "no-cache");
        headers.set("Connection", "keep-alive");
        headers.set("X-Accel-Buffering", "no");
        ex.sendResponseHeaders(200, 0);

        OutputStream os = ex.getResponseBody();
        SseClient client = new SseClient(os, extractSessionToken(ex));
        sseClients.add(client);
        try {
            os.write("event: connected\ndata: {\"status\":\"connected\"}\n\n".getBytes(StandardCharsets.UTF_8));
            os.flush();
            while (!Thread.currentThread().isInterrupted()) {
                Thread.sleep(60_000);
            }
        } catch (Exception ignored) {
        } finally {
            sseClients.remove(client);
            try {
                os.close();
            } catch (IOException ignored) {}
        }
    }

    private void sendHeartbeat() {
        byte[] ping = ": ping\n\n".getBytes(StandardCharsets.UTF_8);
        for (SseClient client : sseClients) {
            writeSseBytes(client, ping);
        }
    }

    private void writeSseBytes(SseClient client, byte[] bytes) {
        try {
            synchronized (client.out) {
                client.out.write(bytes);
                client.out.flush();
            }
        } catch (IOException e) {
            sseClients.remove(client);
        }
    }

    private void broadcastPollEvent(String eventName, Poll poll) {
        String payload = "event: " + eventName + "\ndata: " + pollToJson(poll, null) + "\n\n";
        byte[] bytes = payload.getBytes(StandardCharsets.UTF_8);
        for (SseClient client : sseClients) {
            User clientUser = resolveUserByToken(client.sessionToken);
            if (canViewPoll(clientUser, poll)) {
                writeSseBytes(client, bytes);
            }
        }
    }

    private void broadcastPollDeleted(Poll poll) {
        String payload = "event: poll_deleted\ndata: {\"id\":" + Json.quote(poll.id) + "}\n\n";
        byte[] bytes = payload.getBytes(StandardCharsets.UTF_8);
        for (SseClient client : sseClients) {
            User clientUser = resolveUserByToken(client.sessionToken);
            if (canViewPoll(clientUser, poll)) {
                writeSseBytes(client, bytes);
            }
        }
    }

    private void broadcastPollAccessUpdate(Poll poll, boolean wasPrivate, Set<String> previousAllowedVoterIds) {
        byte[] updateBytes = ("event: poll_voters_updated\ndata: " + pollToJson(poll, null) + "\n\n")
                .getBytes(StandardCharsets.UTF_8);
        byte[] removeBytes = ("event: poll_deleted\ndata: {\"id\":" + Json.quote(poll.id) + "}\n\n")
                .getBytes(StandardCharsets.UTF_8);
        for (SseClient client : sseClients) {
            User clientUser = resolveUserByToken(client.sessionToken);
            if (canViewPoll(clientUser, poll)) {
                writeSseBytes(client, updateBytes);
            } else {
                boolean couldViewBefore = !wasPrivate
                        || (clientUser != null && previousAllowedVoterIds.contains(clientUser.id));
                if (couldViewBefore) {
                    writeSseBytes(client, removeBytes);
                }
            }
        }
    }

    private void notifyUserPrivateVisibilityChange(User target, Poll poll) {
        byte[] updateBytes = ("event: poll_voters_updated\ndata: " + pollToJson(poll, null) + "\n\n")
                .getBytes(StandardCharsets.UTF_8);
        byte[] removeBytes = ("event: poll_deleted\ndata: {\"id\":" + Json.quote(poll.id) + "}\n\n")
                .getBytes(StandardCharsets.UTF_8);
        for (SseClient client : sseClients) {
            User clientUser = resolveUserByToken(client.sessionToken);
            if (clientUser != null && target.id.equals(clientUser.id)) {
                writeSseBytes(client, canViewPoll(clientUser, poll) ? updateBytes : removeBytes);
            }
        }
    }

    // =========================================================================
    // API de Enquetes (com verificação de permissões RBAC)
    // =========================================================================

    private void handlePollsApi(HttpExchange ex) throws IOException {
        addCorsHeaders(ex);
        String method = ex.getRequestMethod().toUpperCase(Locale.ROOT);
        if ("OPTIONS".equals(method)) {
            ex.sendResponseHeaders(204, -1);
            ex.close();
            return;
        }

        User currentUser = getAuthenticatedUser(ex);
        String path = ex.getRequestURI().getPath();
        String suffix = path.equals("/api/polls") || path.equals("/api/polls/")
                ? ""
                : path.substring("/api/polls/".length());
        if (suffix.endsWith("/")) {
            suffix = suffix.substring(0, suffix.length() - 1);
        }

        try {
            if (suffix.isEmpty()) {
                if ("GET".equals(method)) {
                    handleListPolls(ex, currentUser);
                } else if ("POST".equals(method)) {
                    handleCreatePoll(ex, currentUser);
                } else {
                    sendError(ex, 405, "M\u00e9todo n\u00e3o permitido");
                }
                return;
            }

            String[] parts = suffix.split("/");
            String pollId = parts[0];

            if (parts.length == 1) {
                if ("GET".equals(method)) {
                    handleGetPoll(ex, pollId, currentUser);
                } else if ("PATCH".equals(method)) {
                    handlePatchPoll(ex, pollId, currentUser);
                } else if ("DELETE".equals(method)) {
                    handleDeletePoll(ex, pollId, currentUser);
                } else {
                    sendError(ex, 405, "M\u00e9todo n\u00e3o permitido");
                }
                return;
            }

            if (parts.length == 2 && "vote".equals(parts[1]) && "POST".equals(method)) {
                handleVote(ex, pollId, currentUser);
                return;
            }

            if (parts.length == 2 && "report".equals(parts[1]) && "GET".equals(method)) {
                handlePollReport(ex, pollId, currentUser);
                return;
            }

            sendError(ex, 404, "Endpoint n\u00e3o encontrado");
        } catch (IllegalArgumentException e) {
            sendError(ex, 400, e.getMessage());
        } catch (Exception e) {
            e.printStackTrace();
            sendError(ex, 500, "Erro interno do servidor");
        }
    }

    private synchronized void handleListPolls(HttpExchange ex, User currentUser) throws IOException {
        List<Poll> list = new ArrayList<>();
        for (Poll p : polls.values()) {
            if (canViewPoll(currentUser, p)) {
                list.add(p);
            }
        }
        list.sort((a, b) -> Long.compare(b.createdAt, a.createdAt));

        StringBuilder sb = new StringBuilder();
        sb.append("{\"polls\":[");
        for (int i = 0; i < list.size(); i++) {
            if (i > 0) sb.append(',');
            sb.append(pollToJson(list.get(i), currentUser));
        }
        sb.append("]}");
        sendJson(ex, 200, sb.toString());
    }

    private synchronized void handleGetPoll(HttpExchange ex, String pollId, User currentUser) throws IOException {
        Poll poll = polls.get(pollId);
        if (poll == null || !canViewPoll(currentUser, poll)) {
            sendError(ex, 404, "Enquete n\u00e3o encontrada");
            return;
        }
        sendJson(ex, 200, pollToJson(poll, currentUser));
    }

    // =========================================================================
    // Relatórios Detalhados (Individual, Geral e por Seleção)
    // =========================================================================

    private void handleReportsApi(HttpExchange ex) throws IOException {
        addCorsHeaders(ex);
        String method = ex.getRequestMethod().toUpperCase(Locale.ROOT);
        if ("OPTIONS".equals(method)) {
            ex.sendResponseHeaders(204, -1);
            ex.close();
            return;
        }
        if (!"GET".equals(method)) {
            sendError(ex, 405, "M\u00e9todo n\u00e3o permitido");
            return;
        }

        User currentUser = getAuthenticatedUser(ex);
        if (currentUser != null && currentUser.mustChangePassword) {
            sendError(ex, 403, "\u00c9 obrigat\u00f3rio alterar sua senha no primeiro acesso antes de continuar");
            return;
        }

        try {
            handleSummaryReport(ex, currentUser);
        } catch (Exception e) {
            e.printStackTrace();
            sendError(ex, 500, "Erro interno ao gerar relat\u00f3rio");
        }
    }

    private synchronized void handlePollReport(HttpExchange ex, String pollId, User currentUser) throws IOException {
        if (currentUser != null && currentUser.mustChangePassword) {
            sendError(ex, 403, "\u00c9 obrigat\u00f3rio alterar sua senha no primeiro acesso antes de continuar");
            return;
        }
        Poll poll = polls.get(pollId);
        if (poll == null || !canViewPoll(currentUser, poll)) {
            sendError(ex, 404, "Enquete n\u00e3o encontrada");
            return;
        }
        StringBuilder sb = new StringBuilder();
        sb.append('{');
        sb.append("\"generatedAt\":").append(Instant.now().toEpochMilli()).append(',');
        sb.append("\"generatedBy\":").append(Json.quote(currentUser != null ? currentUser.name : "Visitante")).append(',');
        sb.append("\"poll\":").append(pollDetailedReportJson(poll, currentUser));
        sb.append('}');
        sendJson(ex, 200, sb.toString());
    }

    private synchronized void handleSummaryReport(HttpExchange ex, User currentUser) throws IOException {
        String rawQuery = ex.getRequestURI().getRawQuery();
        List<String> requestedIds = new ArrayList<>();
        if (rawQuery != null && !rawQuery.isBlank()) {
            for (String param : rawQuery.split("&")) {
                int eq = param.indexOf('=');
                if (eq > 0 && "ids".equals(param.substring(0, eq))) {
                    String val = java.net.URLDecoder.decode(param.substring(eq + 1), StandardCharsets.UTF_8);
                    for (String id : val.split(",")) {
                        String trimmed = id.trim();
                        if (!trimmed.isEmpty() && !requestedIds.contains(trimmed)) {
                            requestedIds.add(trimmed);
                        }
                    }
                }
            }
        }

        List<Poll> targetPolls = new ArrayList<>();
        String scope;
        if (requestedIds.isEmpty()) {
            scope = "all";
            for (Poll p : polls.values()) {
                if (canViewPoll(currentUser, p)) targetPolls.add(p);
            }
            targetPolls.sort((a, b) -> Long.compare(b.createdAt, a.createdAt));
        } else {
            scope = "selected";
            for (String id : requestedIds) {
                Poll p = polls.get(id);
                if (p != null && canViewPoll(currentUser, p)) targetPolls.add(p);
            }
            if (targetPolls.isEmpty()) {
                sendError(ex, 404, "Nenhuma das enquetes selecionadas foi encontrada");
                return;
            }
        }

        int openPolls = 0;
        int closedPolls = 0;
        int totalVotes = 0;
        int totalVoters = 0;
        Poll mostVoted = null;
        int maxPollVotes = -1;

        for (Poll p : targetPolls) {
            if (p.closed) closedPolls++;
            else openPolls++;
            int pVotes = 0;
            for (Option o : p.options) pVotes += o.votes;
            totalVotes += pVotes;
            totalVoters += p.getVoterCount();
            if (pVotes > maxPollVotes) {
                maxPollVotes = pVotes;
                mostVoted = p;
            }
        }
        double avgVotes = targetPolls.isEmpty() ? 0.0 : ((double) totalVotes) / targetPolls.size();

        StringBuilder sb = new StringBuilder();
        sb.append('{');
        sb.append("\"generatedAt\":").append(Instant.now().toEpochMilli()).append(',');
        sb.append("\"generatedBy\":").append(Json.quote(currentUser != null ? currentUser.name : "Visitante")).append(',');
        sb.append("\"scope\":").append(Json.quote(scope)).append(',');
        sb.append("\"summary\":{");
        sb.append("\"totalPolls\":").append(targetPolls.size()).append(',');
        sb.append("\"openPolls\":").append(openPolls).append(',');
        sb.append("\"closedPolls\":").append(closedPolls).append(',');
        sb.append("\"totalVotes\":").append(totalVotes).append(',');
        sb.append("\"totalAuthenticatedVoters\":").append(totalVoters).append(',');
        sb.append("\"avgVotesPerPoll\":").append(String.format(Locale.US, "%.1f", avgVotes)).append(',');
        sb.append("\"mostVotedPollTitle\":").append(Json.quote(mostVoted != null ? mostVoted.title : "")).append(',');
        sb.append("\"mostVotedPollVotes\":").append(Math.max(0, maxPollVotes));
        sb.append("},\"polls\":[");
        for (int i = 0; i < targetPolls.size(); i++) {
            if (i > 0) sb.append(',');
            sb.append(pollDetailedReportJson(targetPolls.get(i), currentUser));
        }
        sb.append("]}");
        sendJson(ex, 200, sb.toString());
    }

    private String pollDetailedReportJson(Poll poll, User currentUser) {
        int totalVotes = 0;
        for (Option opt : poll.options) totalVotes += opt.votes;

        List<Option> sorted = new ArrayList<>(poll.options);
        sorted.sort((a, b) -> Integer.compare(b.votes, a.votes));

        int maxVotes = sorted.isEmpty() ? 0 : sorted.get(0).votes;
        List<String> leaders = new ArrayList<>();
        if (maxVotes > 0) {
            for (Option o : sorted) {
                if (o.votes == maxVotes) leaders.add(o.text);
            }
        }
        boolean isTie = leaders.size() > 1;
        int runnerUpVotes = sorted.size() > 1 ? sorted.get(1).votes : 0;
        int leadMarginVotes = maxVotes > 0 ? Math.max(0, maxVotes - runnerUpVotes) : 0;
        double leadMarginPct = totalVotes > 0 ? ((double) leadMarginVotes * 100.0) / totalVotes : 0.0;
        int voterCount = poll.getVoterCount();
        double avgVotesPerVoter = voterCount == 0 ? 0.0 : ((double) totalVotes) / voterCount;

        boolean canManage = canManagePoll(currentUser, poll);
        boolean includeAudit = !poll.secretBallot && canManage;
        boolean includeAllowedVoters = (poll.restrictedVoting || poll.privatePoll) && canManage;
        Map<String, String> optNames = new LinkedHashMap<>();
        for (Option o : poll.options) optNames.put(o.id, o.text);

        StringBuilder sb = new StringBuilder();
        sb.append('{');
        sb.append("\"id\":").append(Json.quote(poll.id)).append(',');
        sb.append("\"title\":").append(Json.quote(poll.title)).append(',');
        sb.append("\"description\":").append(Json.quote(poll.description)).append(',');
        sb.append("\"closed\":").append(poll.closed).append(',');
        sb.append("\"multipleChoice\":").append(poll.multipleChoice).append(',');
        sb.append("\"allowMultipleVotes\":").append(poll.allowMultipleVotes).append(',');
        sb.append("\"secretBallot\":").append(poll.secretBallot).append(',');
        sb.append("\"restrictedVoting\":").append(poll.restrictedVoting).append(',');
        sb.append("\"privatePoll\":").append(poll.privatePoll).append(',');
        sb.append("\"allowedVoterCount\":").append((poll.restrictedVoting || poll.privatePoll) ? poll.allowedVoterIds.size() : 0).append(',');
        sb.append("\"createdAt\":").append(poll.createdAt).append(',');
        sb.append("\"createdByName\":").append(Json.quote(poll.createdByName == null ? "Administrador" : poll.createdByName)).append(',');
        sb.append("\"totalVotes\":").append(totalVotes).append(',');
        sb.append("\"voterCount\":").append(voterCount).append(',');
        sb.append("\"avgVotesPerVoter\":").append(String.format(Locale.US, "%.2f", avgVotesPerVoter)).append(',');
        sb.append("\"isTie\":").append(isTie).append(',');
        sb.append("\"leadMarginVotes\":").append(leadMarginVotes).append(',');
        sb.append("\"leadMarginPct\":").append(String.format(Locale.US, "%.1f", leadMarginPct)).append(',');
        sb.append("\"leaders\":[");
        for (int i = 0; i < leaders.size(); i++) {
            if (i > 0) sb.append(',');
            sb.append(Json.quote(leaders.get(i)));
        }
        sb.append("],\"options\":[");
        for (int i = 0; i < sorted.size(); i++) {
            Option opt = sorted.get(i);
            double pct = totalVotes > 0 ? ((double) opt.votes * 100.0) / totalVotes : 0.0;
            boolean isLeader = maxVotes > 0 && opt.votes == maxVotes;
            if (i > 0) sb.append(',');
            sb.append('{');
            sb.append("\"rank\":").append(i + 1).append(',');
            sb.append("\"id\":").append(Json.quote(opt.id)).append(',');
            sb.append("\"text\":").append(Json.quote(opt.text)).append(',');
            sb.append("\"votes\":").append(opt.votes).append(',');
            sb.append("\"percent\":").append(String.format(Locale.US, "%.1f", pct)).append(',');
            sb.append("\"isLeader\":").append(isLeader);
            sb.append('}');
        }
        sb.append("],\"includeAudit\":").append(includeAudit);
        sb.append(",\"voterAudit\":[");
        if (includeAudit) {
            int aIdx = 0;
            for (Map.Entry<String, List<String>> entry : poll.voterChoices.entrySet()) {
                if (aIdx++ > 0) sb.append(',');
                User u = users.get(entry.getKey());
                String uName = u != null ? u.name : "Usu\u00e1rio removido";
                String uHandle = u != null ? u.username : entry.getKey();
                String uRole = u != null ? u.role.name() : "VOTER";
                sb.append('{');
                sb.append("\"name\":").append(Json.quote(uName)).append(',');
                sb.append("\"username\":").append(Json.quote(uHandle)).append(',');
                sb.append("\"role\":").append(Json.quote(uRole)).append(',');
                sb.append("\"choices\":[");
                List<String> chosen = entry.getValue();
                for (int j = 0; j < chosen.size(); j++) {
                    if (j > 0) sb.append(',');
                    String label = optNames.getOrDefault(chosen.get(j), chosen.get(j));
                    sb.append(Json.quote(label));
                }
                sb.append("]}");
            }
        }
        sb.append("],\"includeAllowedVoters\":").append(includeAllowedVoters);
        sb.append(",\"allowedVoters\":[");
        if (includeAllowedVoters) {
            List<User> allowedList = new ArrayList<>();
            for (String uid : poll.allowedVoterIds) {
                User u = users.get(uid);
                if (u != null) allowedList.add(u);
            }
            allowedList.sort((a, b) -> a.name.compareToIgnoreCase(b.name));
            for (int i = 0; i < allowedList.size(); i++) {
                User u = allowedList.get(i);
                if (i > 0) sb.append(',');
                sb.append('{');
                sb.append("\"id\":").append(Json.quote(u.id)).append(',');
                sb.append("\"name\":").append(Json.quote(u.name)).append(',');
                sb.append("\"username\":").append(Json.quote(u.username)).append(',');
                sb.append("\"role\":").append(Json.quote(u.role.name()));
                sb.append('}');
            }
        }
        sb.append("]}");
        return sb.toString();
    }

    @SuppressWarnings("unchecked")
    private synchronized void handleCreatePoll(HttpExchange ex, User currentUser) throws IOException {
        if (currentUser == null) {
            sendError(ex, 401, "Fa\u00e7a login para criar enquetes");
            return;
        }
        if (currentUser.mustChangePassword) {
            sendError(ex, 403, "\u00c9 obrigat\u00f3rio alterar sua senha no primeiro acesso antes de continuar");
            return;
        }
        if (!canCreatePoll(currentUser)) {
            sendError(ex, 403, "Seu perfil (Eleitor) n\u00e3o tem permiss\u00e3o para criar enquetes");
            return;
        }

        String body = readBody(ex);
        Object parsed = Json.parse(body);
        if (!(parsed instanceof Map)) {
            sendError(ex, 400, "Corpo JSON inv\u00e1lido");
            return;
        }
        Map<String, Object> data = (Map<String, Object>) parsed;
        String title = getString(data, "title", "").trim();
        String description = getString(data, "description", "").trim();
        boolean multipleChoice = getBoolean(data, "multipleChoice", false);
        boolean allowMultipleVotes = getBoolean(data, "allowMultipleVotes", false);
        boolean secretBallot = getBoolean(data, "secretBallot", false);
        boolean restrictedVoting = getBoolean(data, "restrictedVoting", false);
        boolean privatePoll = getBoolean(data, "privatePoll", false);
        Set<String> allowedVoterIds = extractValidUserIds(data.get("allowedVoterIds"));
        if (restrictedVoting && allowedVoterIds.isEmpty()) {
            sendError(ex, 400, "Selecione pelo menos um usu\u00e1rio autorizado para a vota\u00e7\u00e3o restrita");
            return;
        }

        if (title.isEmpty() || title.length() > 160) {
            sendError(ex, 400, "A pergunta da enquete deve ter entre 1 e 160 caracteres");
            return;
        }

        Object rawOpts = data.get("options");
        if (!(rawOpts instanceof List)) {
            sendError(ex, 400, "As op\u00e7\u00f5es devem ser enviadas como lista");
            return;
        }
        List<Object> optsList = (List<Object>) rawOpts;
        List<String> cleanOpts = new ArrayList<>();
        for (Object item : optsList) {
            if (item != null) {
                String text = item.toString().trim();
                if (!text.isEmpty()) {
                    if (text.length() > 120) {
                        text = text.substring(0, 120);
                    }
                    cleanOpts.add(text);
                }
            }
        }
        if (cleanOpts.size() < 2 || cleanOpts.size() > 12) {
            sendError(ex, 400, "Informe entre 2 e 12 op\u00e7\u00f5es preenchidas");
            return;
        }

        Poll poll = new Poll();
        poll.id = generateId(7);
        while (polls.containsKey(poll.id)) {
            poll.id = generateId(7);
        }
        poll.title = title;
        poll.description = description.length() > 400 ? description.substring(0, 400) : description;
        poll.multipleChoice = multipleChoice;
        poll.allowMultipleVotes = allowMultipleVotes;
        poll.secretBallot = secretBallot;
        poll.restrictedVoting = restrictedVoting;
        poll.privatePoll = privatePoll;
        if (restrictedVoting || privatePoll) {
            poll.allowedVoterIds.addAll(allowedVoterIds);
        }
        poll.closed = false;
        poll.createdAt = Instant.now().toEpochMilli();
        poll.createdBy = currentUser.id;
        poll.createdByName = currentUser.name;

        int idx = 1;
        for (String optText : cleanOpts) {
            poll.options.add(new Option("opt_" + idx++, optText, 0));
        }

        polls.put(poll.id, poll);
        savePolls();

        broadcastPollEvent("poll_created", poll);
        sendJson(ex, 201, pollToJson(poll, currentUser));
    }

    @SuppressWarnings("unchecked")
    private synchronized void handleVote(HttpExchange ex, String pollId, User currentUser) throws IOException {
        if (currentUser == null) {
            sendError(ex, 401, "Fa\u00e7a login para registrar seu voto");
            return;
        }
        if (currentUser.mustChangePassword) {
            sendError(ex, 403, "\u00c9 obrigat\u00f3rio alterar sua senha no primeiro acesso antes de votar");
            return;
        }
        Poll poll = polls.get(pollId);
        if (poll == null || !canViewPoll(currentUser, poll)) {
            sendError(ex, 404, "Enquete n\u00e3o encontrada");
            return;
        }
        if (poll.closed) {
            sendError(ex, 409, "Esta enquete est\u00e1 encerrada e n\u00e3o aceita mais votos");
            return;
        }
        if (poll.restrictedVoting && !poll.allowedVoterIds.contains(currentUser.id)) {
            sendError(ex, 403, "Voc\u00ea n\u00e3o tem permiss\u00e3o para votar nesta enquete (vota\u00e7\u00e3o restrita a usu\u00e1rios selecionados)");
            return;
        }

        String body = readBody(ex);
        Object parsed = Json.parse(body);
        if (!(parsed instanceof Map)) {
            sendError(ex, 400, "Corpo JSON inv\u00e1lido");
            return;
        }
        Map<String, Object> data = (Map<String, Object>) parsed;

        Object rawIds = data.get("optionIds");
        if (!(rawIds instanceof List)) {
            sendError(ex, 400, "Selecione pelo menos uma op\u00e7\u00e3o");
            return;
        }
        List<Object> idObjs = (List<Object>) rawIds;
        List<String> selectedIds = new ArrayList<>();
        for (Object o : idObjs) {
            if (o != null) {
                String s = o.toString().trim();
                if (!s.isEmpty() && !selectedIds.contains(s)) {
                    selectedIds.add(s);
                }
            }
        }
        if (selectedIds.isEmpty()) {
            sendError(ex, 400, "Selecione pelo menos uma op\u00e7\u00e3o");
            return;
        }
        if (!poll.multipleChoice && selectedIds.size() > 1) {
            sendError(ex, 400, "Esta enquete permite selecionar apenas uma op\u00e7\u00e3o");
            return;
        }

        Map<String, Option> optionMap = new LinkedHashMap<>();
        for (Option opt : poll.options) {
            optionMap.put(opt.id, opt);
        }
        for (String id : selectedIds) {
            if (!optionMap.containsKey(id)) {
                sendError(ex, 400, "Op\u00e7\u00e3o inv\u00e1lida: " + id);
                return;
            }
        }

        String voterKey = currentUser.id;
        boolean alreadyVoted = poll.secretBallot
                ? poll.secretVoters.contains(voterKey)
                : poll.voterChoices.containsKey(voterKey);
        if (!poll.allowMultipleVotes && alreadyVoted) {
            sendError(ex, 409, "Voc\u00ea j\u00e1 votou nesta enquete");
            return;
        }

        for (String id : selectedIds) {
            optionMap.get(id).votes++;
        }
        if (poll.secretBallot) {
            // Registra apenas participação para evitar voto duplicado, sem associar o votante às opções escolhidas
            poll.secretVoters.add(voterKey);
        } else {
            poll.voterChoices.put(voterKey, selectedIds);
        }
        savePolls();

        broadcastPollEvent("poll_updated", poll);
        sendJson(ex, 200, pollToJson(poll, currentUser));
    }

    @SuppressWarnings("unchecked")
    private synchronized void handlePatchPoll(HttpExchange ex, String pollId, User currentUser) throws IOException {
        if (currentUser == null) {
            sendError(ex, 401, "Fa\u00e7a login para gerenciar enquetes");
            return;
        }
        if (currentUser.mustChangePassword) {
            sendError(ex, 403, "\u00c9 obrigat\u00f3rio alterar sua senha no primeiro acesso antes de continuar");
            return;
        }
        Poll poll = polls.get(pollId);
        if (poll == null) {
            sendError(ex, 404, "Enquete n\u00e3o encontrada");
            return;
        }
        if (!canManagePoll(currentUser, poll)) {
            sendError(ex, 403, "Voc\u00ea n\u00e3o tem permiss\u00e3o para alterar esta enquete");
            return;
        }

        String body = readBody(ex);
        Object parsed = Json.parse(body);
        if (!(parsed instanceof Map)) {
            sendError(ex, 400, "Corpo JSON inv\u00e1lido");
            return;
        }
        Map<String, Object> data = (Map<String, Object>) parsed;
        String action = getString(data, "action", "");

        boolean accessUpdated = false;
        boolean wasPrivate = poll.privatePoll;
        Set<String> prevAllowed = new TreeSet<>(poll.allowedVoterIds);

        if ("toggle_close".equals(action)) {
            poll.closed = !poll.closed;
        } else if ("reset".equals(action)) {
            for (Option opt : poll.options) {
                opt.votes = 0;
            }
            poll.voterChoices.clear();
            poll.secretVoters.clear();
        } else if ("update_voters".equals(action)) {
            boolean nextRestricted = getBoolean(data, "restrictedVoting", poll.restrictedVoting);
            boolean nextPrivate = getBoolean(data, "privatePoll", poll.privatePoll);
            Set<String> nextAllowed = extractValidUserIds(data.get("allowedVoterIds"));
            if (nextRestricted && nextAllowed.isEmpty()) {
                sendError(ex, 400, "Selecione pelo menos um usu\u00e1rio autorizado para a vota\u00e7\u00e3o restrita");
                return;
            }
            poll.restrictedVoting = nextRestricted;
            poll.privatePoll = nextPrivate;
            poll.allowedVoterIds.clear();
            if (nextRestricted || nextPrivate) {
                poll.allowedVoterIds.addAll(nextAllowed);
            }
            accessUpdated = true;
        } else if (data.containsKey("closed")) {
            poll.closed = getBoolean(data, "closed", poll.closed);
        } else {
            sendError(ex, 400, "A\u00e7\u00e3o inv\u00e1lida");
            return;
        }

        savePolls();
        if (accessUpdated) {
            broadcastPollAccessUpdate(poll, wasPrivate, prevAllowed);
        } else {
            broadcastPollEvent("poll_updated", poll);
        }
        sendJson(ex, 200, pollToJson(poll, currentUser));
    }

    @SuppressWarnings("unchecked")
    private Set<String> extractValidUserIds(Object raw) {
        Set<String> ids = new TreeSet<>();
        if (!(raw instanceof List)) return ids;
        for (Object item : (List<Object>) raw) {
            if (item != null) {
                String uid = item.toString().trim();
                if (!uid.isEmpty() && users.containsKey(uid)) {
                    ids.add(uid);
                }
            }
        }
        return ids;
    }

    private synchronized void handleDeletePoll(HttpExchange ex, String pollId, User currentUser) throws IOException {
        if (currentUser == null) {
            sendError(ex, 401, "Fa\u00e7a login para excluir enquetes");
            return;
        }
        if (currentUser.mustChangePassword) {
            sendError(ex, 403, "\u00c9 obrigat\u00f3rio alterar sua senha no primeiro acesso antes de continuar");
            return;
        }
        Poll poll = polls.get(pollId);
        if (poll == null) {
            sendError(ex, 404, "Enquete n\u00e3o encontrada");
            return;
        }
        if (!canManagePoll(currentUser, poll)) {
            sendError(ex, 403, "Voc\u00ea n\u00e3o tem permiss\u00e3o para excluir esta enquete");
            return;
        }
        polls.remove(pollId);
        savePolls();
        broadcastPollDeleted(poll);
        sendJson(ex, 200, "{\"deleted\":true,\"id\":" + Json.quote(pollId) + "}");
    }

    private String pollToJson(Poll poll, User currentUser) {
        int totalVotes = 0;
        for (Option opt : poll.options) {
            totalVotes += opt.votes;
        }
        List<String> userVotes = (!poll.secretBallot && currentUser != null)
                ? poll.voterChoices.get(currentUser.id)
                : null;
        boolean hasVoted = currentUser != null && (poll.secretBallot
                ? poll.secretVoters.contains(currentUser.id)
                : userVotes != null);
        boolean canManage = canManagePoll(currentUser, poll);
        boolean canVote = canUserVoteInPoll(currentUser, poll);

        StringBuilder sb = new StringBuilder();
        sb.append('{');
        sb.append("\"id\":").append(Json.quote(poll.id)).append(',');
        sb.append("\"title\":").append(Json.quote(poll.title)).append(',');
        sb.append("\"description\":").append(Json.quote(poll.description)).append(',');
        sb.append("\"multipleChoice\":").append(poll.multipleChoice).append(',');
        sb.append("\"allowMultipleVotes\":").append(poll.allowMultipleVotes).append(',');
        sb.append("\"secretBallot\":").append(poll.secretBallot).append(',');
        sb.append("\"restrictedVoting\":").append(poll.restrictedVoting).append(',');
        sb.append("\"privatePoll\":").append(poll.privatePoll).append(',');
        sb.append("\"allowedVoterCount\":").append((poll.restrictedVoting || poll.privatePoll) ? poll.allowedVoterIds.size() : 0).append(',');
        sb.append("\"closed\":").append(poll.closed).append(',');
        sb.append("\"createdAt\":").append(poll.createdAt).append(',');
        sb.append("\"createdBy\":").append(Json.quote(poll.createdBy == null ? "" : poll.createdBy)).append(',');
        sb.append("\"createdByName\":").append(Json.quote(poll.createdByName == null ? "Administrador" : poll.createdByName)).append(',');
        sb.append("\"canManage\":").append(canManage).append(',');
        sb.append("\"canVote\":").append(canVote).append(',');
        sb.append("\"totalVotes\":").append(totalVotes).append(',');
        sb.append("\"voterCount\":").append(poll.getVoterCount()).append(',');
        sb.append("\"hasVoted\":").append(hasVoted).append(',');
        sb.append("\"allowedVoterIds\":[");
        if (canManage && (poll.restrictedVoting || poll.privatePoll)) {
            int aIdx = 0;
            for (String uid : poll.allowedVoterIds) {
                if (aIdx++ > 0) sb.append(',');
                sb.append(Json.quote(uid));
            }
        }
        sb.append("],\"userVotes\":[");
        if (userVotes != null) {
            for (int i = 0; i < userVotes.size(); i++) {
                if (i > 0) sb.append(',');
                sb.append(Json.quote(userVotes.get(i)));
            }
        }
        sb.append("],\"options\":[");
        for (int i = 0; i < poll.options.size(); i++) {
            Option opt = poll.options.get(i);
            if (i > 0) sb.append(',');
            sb.append('{');
            sb.append("\"id\":").append(Json.quote(opt.id)).append(',');
            sb.append("\"text\":").append(Json.quote(opt.text)).append(',');
            sb.append("\"votes\":").append(opt.votes);
            sb.append('}');
        }
        sb.append("]}");
        return sb.toString();
    }

    // =========================================================================
    // Arquivos Estáticos
    // =========================================================================

    private void handleStatic(HttpExchange ex) throws IOException {
        if (!"GET".equalsIgnoreCase(ex.getRequestMethod()) && !"HEAD".equalsIgnoreCase(ex.getRequestMethod())) {
            ex.sendResponseHeaders(405, -1);
            ex.close();
            return;
        }

        String rawPath = ex.getRequestURI().getPath();
        if (rawPath == null || rawPath.isEmpty() || "/".equals(rawPath)) {
            rawPath = "/index.html";
        }
        String relative = rawPath.startsWith("/") ? rawPath.substring(1) : rawPath;
        Path target = publicDir.resolve(relative).normalize();

        if (!target.startsWith(publicDir) || !Files.exists(target) || Files.isDirectory(target)) {
            if (!relative.contains(".")) {
                target = publicDir.resolve("index.html");
            } else {
                byte[] notFound = "404 Not Found".getBytes(StandardCharsets.UTF_8);
                ex.getResponseHeaders().set("Content-Type", "text/plain; charset=utf-8");
                ex.sendResponseHeaders(404, notFound.length);
                if (!"HEAD".equalsIgnoreCase(ex.getRequestMethod())) {
                    try (OutputStream os = ex.getResponseBody()) {
                        os.write(notFound);
                    }
                }
                ex.close();
                return;
            }
        }

        byte[] content = Files.readAllBytes(target);
        Headers h = ex.getResponseHeaders();
        h.set("Content-Type", guessContentType(target.getFileName().toString()));
        h.set("Cache-Control", "no-cache");
        h.set("X-Content-Type-Options", "nosniff");
        h.set("X-Frame-Options", "SAMEORIGIN");
        h.set("Referrer-Policy", "same-origin");
        ex.sendResponseHeaders(200, content.length);
        if (!"HEAD".equalsIgnoreCase(ex.getRequestMethod())) {
            try (OutputStream os = ex.getResponseBody()) {
                os.write(content);
            }
        }
        ex.close();
    }

    // =========================================================================
    // Persistência de Usuários e Enquetes
    // =========================================================================

    private synchronized void loadUsers() {
        users.clear();
        if (Files.exists(usersFile)) {
            try {
                String json = Files.readString(usersFile, StandardCharsets.UTF_8);
                parseUsersJson(json);
                if (!users.isEmpty()) return;
            } catch (Exception e) {
                System.err.println("Aviso: n\u00e3o foi poss\u00edvel ler " + usersFile + ": " + e.getMessage());
            }
        }
        seedDefaultUsers();
        saveUsers();
    }

    private void seedDefaultUsers() {
        long now = Instant.now().toEpochMilli();

        User admin = new User();
        admin.id = "usr_admin";
        admin.username = "admin";
        admin.name = "Administrador";
        admin.role = Role.ADMIN;
        admin.passwordHash = hashPassword("admin123");
        admin.active = true;
        admin.mustChangePassword = false;
        admin.createdAt = now - 86_400_000L;
        users.put(admin.id, admin);

        User mod = new User();
        mod.id = "usr_mod";
        mod.username = "moderador";
        mod.name = "Marina Organizadora";
        mod.role = Role.MODERATOR;
        mod.passwordHash = hashPassword("mod123");
        mod.active = true;
        mod.mustChangePassword = false;
        mod.createdAt = now - 43_200_000L;
        users.put(mod.id, mod);

        User voter = new User();
        voter.id = "usr_voter";
        voter.username = "eleitor";
        voter.name = "Lucas Participante";
        voter.role = Role.VOTER;
        voter.passwordHash = hashPassword("voto123");
        voter.active = true;
        voter.mustChangePassword = false;
        voter.createdAt = now - 21_600_000L;
        users.put(voter.id, voter);
    }

    @SuppressWarnings("unchecked")
    private void parseUsersJson(String json) {
        Object root = Json.parse(json);
        if (!(root instanceof List)) return;
        for (Object item : (List<Object>) root) {
            if (!(item instanceof Map)) continue;
            Map<String, Object> m = (Map<String, Object>) item;
            User u = new User();
            u.id = getString(m, "id", "usr_" + generateId(7));
            u.username = normalizeUsername(getString(m, "username", ""));
            u.name = getString(m, "name", u.username);
            Role r = Role.fromString(getString(m, "role", "VOTER"));
            u.role = r == null ? Role.VOTER : r;
            u.passwordHash = getString(m, "passwordHash", "");
            u.active = getBoolean(m, "active", true);
            u.mustChangePassword = getBoolean(m, "mustChangePassword", false);
            u.createdAt = getLong(m, "createdAt", Instant.now().toEpochMilli());
            if (!u.username.isEmpty() && !u.passwordHash.isEmpty()) {
                users.put(u.id, u);
            }
        }
    }

    private synchronized void saveUsers() {
        try {
            Files.createDirectories(usersFile.getParent());
            StringBuilder sb = new StringBuilder();
            sb.append("[\n");
            int idx = 0;
            for (User u : users.values()) {
                if (idx++ > 0) sb.append(",\n");
                sb.append("  {");
                sb.append("\"id\":").append(Json.quote(u.id)).append(',');
                sb.append("\"username\":").append(Json.quote(u.username)).append(',');
                sb.append("\"name\":").append(Json.quote(u.name)).append(',');
                sb.append("\"role\":").append(Json.quote(u.role.name())).append(',');
                sb.append("\"passwordHash\":").append(Json.quote(u.passwordHash)).append(',');
                sb.append("\"active\":").append(u.active).append(',');
                sb.append("\"mustChangePassword\":").append(u.mustChangePassword).append(',');
                sb.append("\"createdAt\":").append(u.createdAt);
                sb.append('}');
            }
            sb.append("\n]\n");
            Files.writeString(usersFile, sb.toString(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            System.err.println("Falha ao salvar usu\u00e1rios: " + e.getMessage());
        }
    }

    private synchronized void loadPolls() {
        polls.clear();
        if (Files.exists(dataFile)) {
            try {
                String json = Files.readString(dataFile, StandardCharsets.UTF_8);
                parseStorageJson(json);
                return;
            } catch (Exception e) {
                System.err.println("Aviso: n\u00e3o foi poss\u00edvel ler " + dataFile + ": " + e.getMessage());
            }
        }
        seedSamplePolls();
        savePolls();
    }

    private void seedSamplePolls() {
        long now = Instant.now().toEpochMilli();

        Poll p1 = new Poll();
        p1.id = "team-lunch";
        p1.title = "Onde devemos pedir o almo\u00e7o da equipe nesta sexta?";
        p1.description = "Vote antes do meio-dia! A op\u00e7\u00e3o vencedora define o pedido do grupo.";
        p1.multipleChoice = false;
        p1.allowMultipleVotes = false;
        p1.closed = false;
        p1.createdAt = now - 3_600_000L;
        p1.createdBy = "usr_mod";
        p1.createdByName = "Marina Organizadora";
        p1.options.add(new Option("opt_1", "Pizza napolitana artesanal", 14));
        p1.options.add(new Option("opt_2", "Poke e combinados de sushi", 19));
        p1.options.add(new Option("opt_3", "Tacos e burritos mexicanos", 11));
        p1.options.add(new Option("opt_4", "Wraps e pratos mediterr\u00e2neos", 7));
        polls.put(p1.id, p1);

        Poll p2 = new Poll();
        p2.id = "sprint-focus";
        p2.title = "Quais recursos devemos priorizar na pr\u00f3xima sprint?";
        p2.description = "M\u00faltipla escolha liberada \u2014 marque todos os itens que considerar mais importantes.";
        p2.multipleChoice = true;
        p2.allowMultipleVotes = false;
        p2.closed = false;
        p2.createdAt = now - 7_200_000L;
        p2.createdBy = "usr_admin";
        p2.createdByName = "Administrador";
        p2.options.add(new Option("opt_1", "Notifica\u00e7\u00f5es e atualiza\u00e7\u00f5es em tempo real", 22));
        p2.options.add(new Option("opt_2", "Modo escuro e auditoria de acessibilidade", 18));
        p2.options.add(new Option("opt_3", "Exporta\u00e7\u00e3o de relat\u00f3rios em CSV e PDF", 9));
        p2.options.add(new Option("opt_4", "Suporte offline para dispositivos m\u00f3veis", 15));
        polls.put(p2.id, p2);

        Poll p3 = new Poll();
        p3.id = "q4-retreat";
        p3.title = "Local do Encontro de Fim de Ano da Equipe (Resultado Final)";
        p3.description = "Vota\u00e7\u00e3o encerrada. Obrigado a todos que participaram!";
        p3.multipleChoice = false;
        p3.allowMultipleVotes = false;
        p3.closed = true;
        p3.createdAt = now - 86_400_000L;
        p3.createdBy = "usr_admin";
        p3.createdByName = "Administrador";
        p3.options.add(new Option("opt_1", "Chal\u00e9 na Serra", 26));
        p3.options.add(new Option("opt_2", "Casa na Praia", 19));
        p3.options.add(new Option("opt_3", "Hotel Boutique no Centro", 8));
        polls.put(p3.id, p3);
    }

    @SuppressWarnings("unchecked")
    private void parseStorageJson(String json) {
        Object root = Json.parse(json);
        if (!(root instanceof List)) return;
        for (Object item : (List<Object>) root) {
            if (!(item instanceof Map)) continue;
            Map<String, Object> m = (Map<String, Object>) item;
            Poll poll = new Poll();
            poll.id = getString(m, "id", generateId(7));
            poll.title = getString(m, "title", "Enquete sem t\u00edtulo");
            poll.description = getString(m, "description", "");
            poll.multipleChoice = getBoolean(m, "multipleChoice", false);
            poll.allowMultipleVotes = getBoolean(m, "allowMultipleVotes", false);
            poll.secretBallot = getBoolean(m, "secretBallot", false);
            poll.restrictedVoting = getBoolean(m, "restrictedVoting", false);
            poll.privatePoll = getBoolean(m, "privatePoll", false);
            poll.closed = getBoolean(m, "closed", false);
            poll.createdAt = getLong(m, "createdAt", Instant.now().toEpochMilli());
            poll.createdBy = getString(m, "createdBy", "usr_admin");
            poll.createdByName = getString(m, "createdByName", "Administrador");

            Object opts = m.get("options");
            if (opts instanceof List) {
                for (Object o : (List<Object>) opts) {
                    if (o instanceof Map) {
                        Map<String, Object> om = (Map<String, Object>) o;
                        poll.options.add(new Option(
                                getString(om, "id", "opt_" + (poll.options.size() + 1)),
                                getString(om, "text", ""),
                                (int) getLong(om, "votes", 0)
                        ));
                    }
                }
            }
            if (!poll.secretBallot) {
                Object vc = m.get("voterChoices");
                if (vc instanceof Map) {
                    Map<String, Object> vcm = (Map<String, Object>) vc;
                    for (Map.Entry<String, Object> entry : vcm.entrySet()) {
                        if (entry.getValue() instanceof List) {
                            List<String> chosen = new ArrayList<>();
                            for (Object cid : (List<Object>) entry.getValue()) {
                                if (cid != null) chosen.add(cid.toString());
                            }
                            poll.voterChoices.put(entry.getKey(), chosen);
                        }
                    }
                }
            }
            Object sv = m.get("secretVoters");
            if (sv instanceof List) {
                for (Object vid : (List<Object>) sv) {
                    if (vid != null) {
                        String s = vid.toString().trim();
                        if (!s.isEmpty()) poll.secretVoters.add(s);
                    }
                }
            }
            Object av = m.get("allowedVoterIds");
            if (av instanceof List) {
                for (Object vid : (List<Object>) av) {
                    if (vid != null) {
                        String s = vid.toString().trim();
                        if (!s.isEmpty()) poll.allowedVoterIds.add(s);
                    }
                }
            }
            polls.put(poll.id, poll);
        }
    }

    private synchronized void savePolls() {
        try {
            Files.createDirectories(dataFile.getParent());
            StringBuilder sb = new StringBuilder();
            sb.append("[\n");
            int idx = 0;
            for (Poll p : polls.values()) {
                if (idx++ > 0) sb.append(",\n");
                sb.append("  {");
                sb.append("\"id\":").append(Json.quote(p.id)).append(',');
                sb.append("\"title\":").append(Json.quote(p.title)).append(',');
                sb.append("\"description\":").append(Json.quote(p.description)).append(',');
                sb.append("\"multipleChoice\":").append(p.multipleChoice).append(',');
                sb.append("\"allowMultipleVotes\":").append(p.allowMultipleVotes).append(',');
                sb.append("\"secretBallot\":").append(p.secretBallot).append(',');
                sb.append("\"restrictedVoting\":").append(p.restrictedVoting).append(',');
                sb.append("\"privatePoll\":").append(p.privatePoll).append(',');
                sb.append("\"closed\":").append(p.closed).append(',');
                sb.append("\"createdAt\":").append(p.createdAt).append(',');
                sb.append("\"createdBy\":").append(Json.quote(p.createdBy == null ? "" : p.createdBy)).append(',');
                sb.append("\"createdByName\":").append(Json.quote(p.createdByName == null ? "Administrador" : p.createdByName)).append(',');
                sb.append("\"options\":[");
                for (int i = 0; i < p.options.size(); i++) {
                    Option o = p.options.get(i);
                    if (i > 0) sb.append(',');
                    sb.append("{\"id\":").append(Json.quote(o.id))
                            .append(",\"text\":").append(Json.quote(o.text))
                            .append(",\"votes\":").append(o.votes).append('}');
                }
                sb.append("],\"voterChoices\":{");
                if (!p.secretBallot) {
                    int vIdx = 0;
                    for (Map.Entry<String, List<String>> entry : p.voterChoices.entrySet()) {
                        if (vIdx++ > 0) sb.append(',');
                        sb.append(Json.quote(entry.getKey())).append(":[");
                        List<String> list = entry.getValue();
                        for (int j = 0; j < list.size(); j++) {
                            if (j > 0) sb.append(',');
                            sb.append(Json.quote(list.get(j)));
                        }
                        sb.append(']');
                    }
                }
                sb.append("},\"secretVoters\":[");
                if (p.secretBallot) {
                    int sIdx = 0;
                    for (String voterId : p.secretVoters) {
                        if (sIdx++ > 0) sb.append(',');
                        sb.append(Json.quote(voterId));
                    }
                }
                sb.append("],\"allowedVoterIds\":[");
                if (p.restrictedVoting || p.privatePoll) {
                    int aIdx = 0;
                    for (String voterId : p.allowedVoterIds) {
                        if (aIdx++ > 0) sb.append(',');
                        sb.append(Json.quote(voterId));
                    }
                }
                sb.append("]}");
            }
            sb.append("\n]\n");
            Files.writeString(dataFile, sb.toString(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            System.err.println("Falha ao salvar enquetes: " + e.getMessage());
        }
    }

    // =========================================================================
    // Helpers HTTP & JSON
    // =========================================================================

    private static void addCorsHeaders(HttpExchange ex) {
        Headers h = ex.getResponseHeaders();
        String origin = ex.getRequestHeaders().getFirst("Origin");
        if (origin != null && !origin.isEmpty()) {
            h.set("Access-Control-Allow-Origin", origin);
            h.set("Access-Control-Allow-Credentials", "true");
        } else {
            h.set("Access-Control-Allow-Origin", "*");
        }
        h.set("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS");
        h.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
    }

    private static void sendJson(HttpExchange ex, int status, String json) throws IOException {
        byte[] bytes = json.getBytes(StandardCharsets.UTF_8);
        ex.getResponseHeaders().set("Content-Type", "application/json; charset=utf-8");
        ex.getResponseHeaders().set("Cache-Control", "no-store");
        ex.sendResponseHeaders(status, bytes.length);
        try (OutputStream os = ex.getResponseBody()) {
            os.write(bytes);
        }
        ex.close();
    }

    private static void sendError(HttpExchange ex, int status, String message) throws IOException {
        sendJson(ex, status, "{\"error\":" + Json.quote(message) + "}");
    }

    private static String readBody(HttpExchange ex) throws IOException {
        try (InputStream is = ex.getRequestBody(); ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
            byte[] buf = new byte[4096];
            int len;
            int total = 0;
            while ((len = is.read(buf)) != -1) {
                total += len;
                if (total > 1_000_000) {
                    throw new IllegalArgumentException("Payload muito grande");
                }
                baos.write(buf, 0, len);
            }
            return baos.toString(StandardCharsets.UTF_8);
        }
    }

    private static String generateId(int length) {
        StringBuilder sb = new StringBuilder(length);
        for (int i = 0; i < length; i++) {
            sb.append(ID_CHARS.charAt(RANDOM.nextInt(ID_CHARS.length())));
        }
        return sb.toString();
    }

    private static String guessContentType(String fileName) {
        String lower = fileName.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".html")) return "text/html; charset=utf-8";
        if (lower.endsWith(".css")) return "text/css; charset=utf-8";
        if (lower.endsWith(".js")) return "application/javascript; charset=utf-8";
        if (lower.endsWith(".json")) return "application/json; charset=utf-8";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".ico")) return "image/x-icon";
        return "application/octet-stream";
    }

    private static String getString(Map<String, Object> m, String key, String def) {
        Object v = m.get(key);
        return v == null ? def : v.toString();
    }

    private static boolean getBoolean(Map<String, Object> m, String key, boolean def) {
        Object v = m.get(key);
        if (v instanceof Boolean) return (Boolean) v;
        if (v instanceof String) return Boolean.parseBoolean((String) v);
        return def;
    }

    private static long getLong(Map<String, Object> m, String key, long def) {
        Object v = m.get(key);
        if (v instanceof Number) return ((Number) v).longValue();
        if (v instanceof String) {
            try {
                return Long.parseLong((String) v);
            } catch (NumberFormatException ignored) {}
        }
        return def;
    }

    static final class Json {
        private final String src;
        private int pos;

        private Json(String src) {
            this.src = src;
        }

        static Object parse(String text) {
            if (text == null || text.isBlank()) {
                throw new IllegalArgumentException("Corpo JSON vazio");
            }
            Json p = new Json(text);
            Object val = p.readValue();
            p.skipWs();
            if (p.pos != p.src.length()) {
                throw new IllegalArgumentException("Caracteres extras no JSON");
            }
            return val;
        }

        static String quote(String s) {
            if (s == null) return "null";
            StringBuilder sb = new StringBuilder(s.length() + 2);
            sb.append('"');
            for (int i = 0; i < s.length(); i++) {
                char c = s.charAt(i);
                switch (c) {
                    case '"': sb.append("\\\""); break;
                    case '\\': sb.append("\\\\"); break;
                    case '\b': sb.append("\\b"); break;
                    case '\f': sb.append("\\f"); break;
                    case '\n': sb.append("\\n"); break;
                    case '\r': sb.append("\\r"); break;
                    case '\t': sb.append("\\t"); break;
                    default:
                        if (c < 0x20) {
                            sb.append(String.format("\\u%04x", (int) c));
                        } else {
                            sb.append(c);
                        }
                }
            }
            sb.append('"');
            return sb.toString();
        }

        private Object readValue() {
            skipWs();
            if (pos >= src.length()) throw new IllegalArgumentException("Fim inesperado no JSON");
            char c = src.charAt(pos);
            if (c == '{') return readObject();
            if (c == '[') return readArray();
            if (c == '"') return readString();
            if (c == 't' && src.startsWith("true", pos)) { pos += 4; return Boolean.TRUE; }
            if (c == 'f' && src.startsWith("false", pos)) { pos += 5; return Boolean.FALSE; }
            if (c == 'n' && src.startsWith("null", pos)) { pos += 4; return null; }
            if (c == '-' || (c >= '0' && c <= '9')) return readNumber();
            throw new IllegalArgumentException("Caractere inesperado em " + pos + ": " + c);
        }

        private Map<String, Object> readObject() {
            pos++;
            Map<String, Object> map = new LinkedHashMap<>();
            skipWs();
            if (pos < src.length() && src.charAt(pos) == '}') {
                pos++;
                return map;
            }
            while (true) {
                skipWs();
                if (pos >= src.length() || src.charAt(pos) != '"') {
                    throw new IllegalArgumentException("Chave esperada em " + pos);
                }
                String key = readString();
                skipWs();
                if (pos >= src.length() || src.charAt(pos) != ':') {
                    throw new IllegalArgumentException("Esperado ':' em " + pos);
                }
                pos++;
                Object val = readValue();
                map.put(key, val);
                skipWs();
                if (pos >= src.length()) throw new IllegalArgumentException("Objeto JSON n\u00e3o fechado");
                char sep = src.charAt(pos++);
                if (sep == '}') return map;
                if (sep != ',') throw new IllegalArgumentException("Esperado ',' ou '}' em " + (pos - 1));
            }
        }

        private List<Object> readArray() {
            pos++;
            List<Object> list = new ArrayList<>();
            skipWs();
            if (pos < src.length() && src.charAt(pos) == ']') {
                pos++;
                return list;
            }
            while (true) {
                list.add(readValue());
                skipWs();
                if (pos >= src.length()) throw new IllegalArgumentException("Array JSON n\u00e3o fechado");
                char sep = src.charAt(pos++);
                if (sep == ']') return list;
                if (sep != ',') throw new IllegalArgumentException("Esperado ',' ou ']' em " + (pos - 1));
            }
        }

        private String readString() {
            pos++;
            StringBuilder sb = new StringBuilder();
            while (pos < src.length()) {
                char c = src.charAt(pos++);
                if (c == '"') return sb.toString();
                if (c == '\\') {
                    if (pos >= src.length()) throw new IllegalArgumentException("Escape incompleto");
                    char esc = src.charAt(pos++);
                    switch (esc) {
                        case '"': sb.append('"'); break;
                        case '\\': sb.append('\\'); break;
                        case '/': sb.append('/'); break;
                        case 'b': sb.append('\b'); break;
                        case 'f': sb.append('\f'); break;
                        case 'n': sb.append('\n'); break;
                        case 'r': sb.append('\r'); break;
                        case 't': sb.append('\t'); break;
                        case 'u':
                            if (pos + 4 > src.length()) throw new IllegalArgumentException("Escape unicode inv\u00e1lido");
                            int code = Integer.parseInt(src.substring(pos, pos + 4), 16);
                            sb.append((char) code);
                            pos += 4;
                            break;
                        default:
                            throw new IllegalArgumentException("Escape inv\u00e1lido: \\" + esc);
                    }
                } else {
                    sb.append(c);
                }
            }
            throw new IllegalArgumentException("String n\u00e3o fechada");
        }

        private Number readNumber() {
            int start = pos;
            if (src.charAt(pos) == '-') pos++;
            while (pos < src.length() && Character.isDigit(src.charAt(pos))) pos++;
            boolean isFloat = false;
            if (pos < src.length() && src.charAt(pos) == '.') {
                isFloat = true;
                pos++;
                while (pos < src.length() && Character.isDigit(src.charAt(pos))) pos++;
            }
            if (pos < src.length() && (src.charAt(pos) == 'e' || src.charAt(pos) == 'E')) {
                isFloat = true;
                pos++;
                if (pos < src.length() && (src.charAt(pos) == '+' || src.charAt(pos) == '-')) pos++;
                while (pos < src.length() && Character.isDigit(src.charAt(pos))) pos++;
            }
            String numStr = src.substring(start, pos);
            return isFloat ? Double.parseDouble(numStr) : Long.parseLong(numStr);
        }

        private void skipWs() {
            while (pos < src.length()) {
                char c = src.charAt(pos);
                if (c == ' ' || c == '\t' || c == '\r' || c == '\n') pos++;
                else break;
            }
        }
    }
}
