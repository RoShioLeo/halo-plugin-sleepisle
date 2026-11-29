package cloud.lemonslice.sleepisle;

import static org.junit.jupiter.api.Assertions.*;
import com.fasterxml.jackson.databind.JsonNode;
import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.lang.reflect.Proxy;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import reactor.core.publisher.Mono;
import run.halo.app.plugin.ReactiveSettingFetcher;

class CalendarAiTest {
    @Test @Timeout(10) void textOnlyAiEnrichmentIsCachedAcrossReloadAndNeverForwardsPrivateFields()throws Exception{
        var calls=new AtomicInteger();var payload=new AtomicReference<JsonNode>();var auth=new AtomicReference<String>();
        var server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
        server.createContext("/v1/chat/completions",exchange->{
            calls.incrementAndGet();auth.set(exchange.getRequestHeaders().getFirst("Authorization"));payload.set(CalendarSource.JSON.readTree(exchange.getRequestBody()));
            var result=new CalendarSourceTest().result();result.put("summary","AI 整理的活動摘要");result.withArray("bonuses").addObject().put("type","future.rule").put("rawText","未適配獎勵").putObject("params").put("amount",3);
            var response=CalendarSource.JSON.createObjectNode();response.putArray("choices").addObject().put("finish_reason","stop").putObject("message").put("content",result.toString());
            byte[] bytes=response.toString().getBytes(StandardCharsets.UTF_8);exchange.getResponseHeaders().set("Content-Type","application/json");exchange.sendResponseHeaders(200,bytes.length);exchange.getResponseBody().write(bytes);exchange.close();
        });server.start();
        try{
            var config=new CalendarConfig(true,true,6,"calendar-text","");
            // Screenshot recognition is disabled, while the separate calendar feature may use the configured provider.
            var provider=new VisionConfig(false,"http://127.0.0.1:"+server.getAddress().getPort()+"/v1","vision-model","calendar-fixture-key",true,false,1);
            var settings=(ReactiveSettingFetcher)Proxy.newProxyInstance(getClass().getClassLoader(),new Class<?>[]{ReactiveSettingFetcher.class},(proxy,method,args)->Mono.just(args[0].equals("calendar")?config:provider));
            var db=new AccountArchivesTest();var source=new CalendarServiceTest.Source();var service=new CalendarService(db.client,settings,source,new VisionClient(),CalendarServiceTest.glyphLens());
            service.read().block(Duration.ofSeconds(3));
            boolean saved=false;
            for(int i=0;i<150;i++){
                var row=db.rows.get(CalendarService.RESOURCE);
                if(row!=null&&row.getData().get("payload").contains("aiSignature")){saved=true;break;}Thread.sleep(20);
            }
            assertTrue(saved,"AI enrichment must be persisted");assertEquals(1,calls.get());assertEquals("Bearer calendar-fixture-key",auth.get());
            var sent=payload.get();assertEquals("calendar-text",sent.path("model").asText());
            var input=CalendarSource.JSON.readTree(sent.path("messages").get(1).path("content").asText());
            assertTrue(input.has("body"));assertTrue(input.has("times"));assertFalse(input.has("images"));assertFalse(input.has("profiles"));assertFalse(input.has("apiKey"));
            var current=service.read().block(Duration.ofSeconds(3));assertEquals("ai",current.path("events").get(0).path("extraction").asText());
            var reloaded=new CalendarService(db.client,settings,source,new VisionClient(),CalendarServiceTest.glyphLens()).read().block(Duration.ofSeconds(3));
            assertEquals("ai",reloaded.path("events").get(0).path("extraction").asText());assertEquals(1,calls.get());
        }finally{server.stop(0);}
    }
}
