package in.barter;

import java.util.UUID;
import java.util.concurrent.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;

@SpringBootTest(properties={
    "spring.datasource.url=${TEST_URL:jdbc:h2:mem:trade;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE}",
    "spring.datasource.username=${TEST_USER:sa}",
    "spring.datasource.password=${TEST_PASSWORD:}"
})
@AutoConfigureMockMvc
class MarketplaceTest {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate db;
    String request(MockHttpSession session,String path,String body,int status) throws Exception {
        var request=body==null?get("/api"+path):post("/api"+path).contentType("application/json").content(body);
        var response=mvc.perform(request.session(session)).andReturn().getResponse();
        assertEquals(status,response.getStatus(),path);
        return response.getContentAsString();
    }
    String create(MockHttpSession s,String path,String body) throws Exception {
        return json.readTree(request(s,path,body,200)).get("id").asText();
    }
    MockHttpSession account() throws Exception {
        var session=new MockHttpSession();
        String handle="u"+UUID.randomUUID().toString().substring(0,8);
        String body=json.writeValueAsString(new Accounts.Credentials(handle,UUID.randomUUID().toString()));
        request(session,"/session/register",body,200);
        request(session,"/session/register",body,409);
        request(session,"/session/login",body,200);
        return session;
    }
    @Test void compete() throws Exception {
        var seller=account();
        var first=account();
        var second=account();
        request(new MockHttpSession(),"/offers",null,401);
        String item="""
          {"title":"Desk","city":"Trichy","mode":"BOTH","price":150000}
          """;
        String target=create(seller,"/listings",item);
        String give=create(first,"/listings",item);
        String swap=json.writeValueAsString(new Marketplace.Proposal(UUID.fromString(target),UUID.fromString(give),0L));
        request(second,"/offers",swap,400);
        String a="/offers/"+create(first,"/offers",swap);
        String cash=json.writeValueAsString(new Marketplace.Proposal(UUID.fromString(target),null,100000L));
        String b="/offers/"+create(second,"/offers",cash);
        String v1=json.writeValueAsString(new Marketplace.Decision(1,12000L));
        String v2=json.writeValueAsString(new Marketplace.Decision(2,null));
        request(second,a+"/history",null,404);
        request(first,a+"/accept",v1,403);
        request(seller,a+"/counter",v1,200);
        request(first,a+"/accept",v1,409);
        assertEquals(2,json.readTree(request(first,a+"/history",null,200)).size());
        var gate=new CyclicBarrier(2);
        var pool=Executors.newFixedThreadPool(2);
        try{
            var one=pool.submit(()->{gate.await();return mvc.perform(post("/api"+a+"/accept").session(first).contentType("application/json").content(v2)).andReturn().getResponse().getStatus();});
            var two=pool.submit(()->{gate.await();return mvc.perform(post("/api"+b+"/accept").session(seller).contentType("application/json").content(v1)).andReturn().getResponse().getStatus();});
            int left=one.get(15,TimeUnit.SECONDS), right=two.get(15,TimeUnit.SECONDS);
            assertTrue((left==200&&right==409)||(left==409&&right==200),left+" "+right);
            assertEquals(1,db.queryForObject("SELECT count(*) FROM reservations WHERE listing_id=?",Integer.class,UUID.fromString(target)));
            assertEquals(left==200?1:0,db.queryForObject("SELECT count(*) FROM reservations WHERE listing_id=?",Integer.class,UUID.fromString(give)));
            assertFalse(request(first,"/listings?q=Trichy",null,200).contains(target));
        }finally{pool.shutdownNow();}
    }
}


