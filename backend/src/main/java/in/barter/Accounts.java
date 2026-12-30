package in.barter;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Locale;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import static org.springframework.http.HttpStatus.*;

@RestController
@RequestMapping("/api")
class Accounts {
    private final JdbcTemplate db;
    private final SecureRandom random = new SecureRandom();

    Accounts(JdbcTemplate db) { this.db = db; }
    record Credentials(String handle, String password) {}
    record Profile(String handle) {}

    static String member(HttpSession session) {
        if (session.getAttribute("handle") instanceof String handle) return handle;
        throw new ResponseStatusException(UNAUTHORIZED);
    }

    private byte[] derive(String password, byte[] salt) throws Exception {
        var spec = new PBEKeySpec(password.toCharArray(), salt, 600000, 256);
        try {
            return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded();
        } finally { spec.clearPassword(); }
    }

    @PostMapping(value="/session/{action:register|login}", consumes="application/json")
    Profile authenticate(@PathVariable String action, @RequestBody Credentials input,
                         HttpServletRequest request) throws Exception {
        if (input.handle()==null || !input.handle().matches("[A-Za-z0-9_]{3,24}") ||
            input.password()==null || input.password().length()<12 || input.password().length()>128)
            throw new ResponseStatusException(BAD_REQUEST);
        String name = input.handle().toLowerCase(Locale.ROOT);
        if (action.equals("register")) {
            byte[] salt = new byte[16];
            random.nextBytes(salt);
            try {
                db.update("INSERT INTO members VALUES(?,?,?)", name, salt, derive(input.password(),salt));
            } catch (DuplicateKeyException e) { throw new ResponseStatusException(CONFLICT); }
        } else {
            var rows = db.queryForList("SELECT salt,verifier FROM members WHERE handle=?",name);
            byte[] salt = rows.isEmpty() ? new byte[16] : (byte[])rows.get(0).get("salt");
            byte[] candidate = derive(input.password(),salt);
            if (rows.isEmpty() || !MessageDigest.isEqual(candidate,(byte[])rows.get(0).get("verifier")))
                throw new ResponseStatusException(UNAUTHORIZED);
        }
        var session = request.getSession();
        request.changeSessionId();
        session.setAttribute("handle",name);
        return new Profile(name);
    }

    @GetMapping("/session")
    Profile profile(HttpSession session) { return new Profile(member(session)); }

    @DeleteMapping("/session")
    void logout(HttpSession session) { session.invalidate(); }
}
