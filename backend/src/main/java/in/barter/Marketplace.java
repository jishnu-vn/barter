package in.barter;

import jakarta.servlet.http.HttpSession;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import static org.springframework.http.HttpStatus.*;
import static in.barter.Accounts.member;

@RestController
@RequestMapping("/api")
class Marketplace {
    private final JdbcTemplate db;
    Marketplace(JdbcTemplate db) { this.db = db; }

    record ListingInput(String title,String city,String mode,Long price) {}
    record Listing(UUID id,String ownerName,String title,String city,String mode,Long price,boolean available) {}
    record Proposal(UUID target, UUID offered, Long buyerPays) {}
    record Decision(int revision, Long buyerPays) {}
    record Offer(UUID id,UUID target,UUID offered,String buyer,String seller,String status,
                 int revision,String author,long buyerPays) {}
    record Revision(int revision,String author,long buyerPays) {}
    record Ticket(UUID id) {}

    private static final String TERMS = """
        SELECT o.*,t.author,t.buyer_pays FROM offers o
        JOIN terms t ON t.offer_id=o.id AND t.revision=o.revision
        """;

    private static void valid(boolean ok) {
        if (!ok) throw new ResponseStatusException(BAD_REQUEST);
    }

    @GetMapping("/listings")
    List<Listing> browse(@RequestParam(defaultValue="") String q,
                         @RequestParam(defaultValue="0") int offset) {
        valid(offset>=0 && q.length()<=100);
        return db.query("""
            SELECT * FROM listings WHERE available AND
            (lower(title) LIKE lower(?) OR lower(city) LIKE lower(?))
            ORDER BY created_at DESC,id LIMIT 50 OFFSET ?
            """, org.springframework.jdbc.core.DataClassRowMapper.newInstance(Listing.class),
            "%"+q+"%", "%"+q+"%",offset);
    }

    @PostMapping(value="/listings", consumes="application/json")
    Ticket list(HttpSession session,@RequestBody ListingInput p) {
        String owner=member(session);
        valid(p.title()!=null && !p.title().isBlank() && p.title().length()<=100 &&
              p.city()!=null && !p.city().isBlank() && p.city().length()<=60 &&
              p.mode()!=null && Set.of("BUY","SWAP","BOTH").contains(p.mode()));
        valid(p.mode().equals("SWAP") ? p.price()==null :
              p.price()!=null && p.price()>0 && p.price()<=100000000);
        UUID id=UUID.randomUUID();
        db.update("INSERT INTO listings(id,owner_name,title,city,mode,price) VALUES(?,?,?,?,?,?)",
                  id,owner,p.title().trim(),p.city().trim(),p.mode(),p.price());
        return new Ticket(id);
    }

    private Map<UUID,Listing> lock(UUID target, UUID offered) {
        valid(target!=null && !target.equals(offered));
        // All writers take inventory locks in the same order before touching any offer.
        var items=new HashMap<UUID,Listing>();
        var rows=db.query("SELECT * FROM listings WHERE id IN (?,?) ORDER BY id FOR UPDATE",
            org.springframework.jdbc.core.DataClassRowMapper.newInstance(Listing.class),
            target,offered==null?target:offered);
        for (Listing row:rows) {
            if (!row.available()) throw new ResponseStatusException(CONFLICT);
            items.put(row.id(),row);
        }
        if (items.size()!=(offered==null?1:2)) throw new ResponseStatusException(NOT_FOUND);
        return items;
    }

    private void checkAmount(Long amount, Listing item, UUID offered) {
        valid(amount!=null && amount>=-100000000 && amount<=100000000);
        if (offered==null) valid(item.price()!=null && amount>0 && amount<=item.price());
    }

    @Transactional
    @PostMapping(value="/offers", consumes="application/json")
    public Ticket propose(HttpSession session,@RequestBody Proposal p) {
        String buyer=member(session);
        var items=lock(p.target(),p.offered());
        var target=items.get(p.target());
        valid(!target.ownerName().equals(buyer));
        if (p.offered()!=null) {
            var source=items.get(p.offered());
            valid(source.ownerName().equals(buyer) && !source.mode().equals("BUY") && !target.mode().equals("BUY"));
        }
        checkAmount(p.buyerPays(),target,p.offered());
        UUID id=UUID.randomUUID();
        db.update("INSERT INTO offers VALUES(?,?,?,?,?,'OPEN',1)",id,p.target(),p.offered(),buyer,target.ownerName());
        db.update("INSERT INTO terms VALUES(?,1,?,?)",id,buyer,p.buyerPays());
        return new Ticket(id);
    }

    @GetMapping("/offers")
    List<Offer> offers(HttpSession session) {
        String name=member(session);
        return db.query(TERMS+" WHERE buyer=? OR seller=?",
            org.springframework.jdbc.core.DataClassRowMapper.newInstance(Offer.class),name,name);
    }

    private Offer read(UUID id,String name) {
        var rows=db.query(TERMS+" WHERE o.id=? AND (buyer=? OR seller=?)",
            org.springframework.jdbc.core.DataClassRowMapper.newInstance(Offer.class),id,name,name);
        if (rows.isEmpty()) throw new ResponseStatusException(NOT_FOUND);
        return rows.get(0);
    }

    @GetMapping("/offers/{id}/history")
    List<Revision> history(HttpSession session,@PathVariable UUID id) {
        read(id,member(session));
        return db.query("SELECT * FROM terms WHERE offer_id=? ORDER BY revision",
            org.springframework.jdbc.core.DataClassRowMapper.newInstance(Revision.class),id);
    }

    @Transactional
    @PostMapping(value="/offers/{id}/{action:accept|counter|decline|withdraw}", consumes="application/json")
    public Offer decide(HttpSession session,@PathVariable UUID id,@PathVariable String action,
                        @RequestBody Decision decision) {
        String name=member(session);
        Offer initial=read(id,name);
        var items=lock(initial.target(),initial.offered());
        Offer o=read(id,name);
        if (!o.status().equals("OPEN") || decision.revision()!=o.revision())
            throw new ResponseStatusException(CONFLICT);
        if (name.equals(o.author())!=action.equals("withdraw")) throw new ResponseStatusException(FORBIDDEN);
        switch(action) {
            case "accept" -> {
                db.update("UPDATE offers SET status='ACCEPTED' WHERE id=?",id);
                for (UUID item:items.keySet()) {
                    db.update("INSERT INTO reservations VALUES(?,?)",item,id);
                    db.update("UPDATE listings SET available=false WHERE id=?",item);
                }
                db.update("""
                    UPDATE offers SET status='CLOSED' WHERE status='OPEN' AND
                    (target IN (?,?) OR offered IN (?,?))
                    """,o.target(),o.offered(),o.target(),o.offered());
            }
            case "counter" -> {
                checkAmount(decision.buyerPays(),items.get(o.target()),o.offered());
                db.update("INSERT INTO terms VALUES(?,?,?,?)",id,o.revision()+1,name,decision.buyerPays());
                db.update("UPDATE offers SET revision=revision+1 WHERE id=?",id);
            }
            default -> db.update("UPDATE offers SET status=? WHERE id=?",
                action.equals("withdraw")?"WITHDRAWN":"DECLINED",id);
        }
        return read(id,name);
    }
}
