package cloud.lemonslice.sleepisle;

import static org.junit.jupiter.api.Assertions.*;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.BooleanSupplier;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.springframework.test.util.ReflectionTestUtils;
import reactor.core.publisher.Mono;

class GlyphLensClientTest {
    static class Api implements AutoCloseable {
        final AtomicInteger calls=new AtomicInteger();final AtomicInteger version=new AtomicInteger(1);final AtomicInteger status=new AtomicInteger(200);
        final AtomicReference<JsonNode> sent=new AtomicReference<>();final HttpServer server;
        Api()throws Exception{
            server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
            server.createContext("/apis/api.glyphlens.lemonslice.cloud/v1alpha1/convert",exchange->{
                calls.incrementAndGet();sent.set(CalendarSource.JSON.readTree(exchange.getRequestBody()));
                assertNull(exchange.getRequestHeaders().getFirst("Cookie"));assertNull(exchange.getRequestHeaders().getFirst("Authorization"));
                var reply=CalendarSource.JSON.createObjectNode();reply.put("schemaVersion",1).put("mode","one2one").put("dictionaryVersion","1.0."+version.get()).put("dictionaryRevision",version.get()).putNull("lexiconRevision");
                reply.putArray("texts").add("【活动】已转换的标题 "+version.get()).add("已转换的正文 "+version.get()+"\n2026/12/7 04:00，1.5 倍。");
                var bytes=reply.toString().getBytes(StandardCharsets.UTF_8);exchange.getResponseHeaders().set("Content-Type","application/json");exchange.sendResponseHeaders(status.get(),bytes.length);exchange.getResponseBody().write(bytes);exchange.close();
            });server.start();
        }
        GlyphLensClient client(){
            return new GlyphLensClient(new run.halo.app.infra.ExternalUrlSupplier(){
                public URI get(){return URI.create("/");}
                public java.net.URL getURL(org.springframework.http.HttpRequest request){throw new AssertionError("Must use the configured site address");}
                public java.net.URL getRaw(){try{return URI.create("http://127.0.0.1:"+server.getAddress().getPort()+"/").toURL();}catch(Exception error){throw new IllegalStateException(error);}}
            });
        }
        @Override public void close(){server.stop(0);}
    }
    static void await(BooleanSupplier check)throws Exception{for(int i=0;i<150;i++){if(check.getAsBoolean())return;Thread.sleep(20);}assertTrue(check.getAsBoolean());}
    static void refresh(CalendarService service)throws Exception{await(()->ReflectionTestUtils.getField(service,"inFlight")==null);ReflectionTestUtils.setField(service,"attempted",Instant.now().minus(Duration.ofHours(24)));service.forceRefresh().block(Duration.ofSeconds(2));}
    static ObjectNode saved(AccountArchivesTest db)throws Exception{return (ObjectNode)CalendarSource.JSON.readTree(db.rows.get(CalendarService.RESOURCE).getData().get("payload")).path("articles").get(0);}

    @Test @Timeout(15) void announcementsFreezeTheCurrentConversionAndOnlyNewSourceContentUsesNewRules()throws Exception{
        try(var api=new Api()){
            var db=new AccountArchivesTest();var source=new CalendarServiceTest.Source();var client=api.client();
            var service=new CalendarService(db.client,CalendarServiceTest.settings(true),source,new VisionClient(),client);
            service.read().block(Duration.ofSeconds(3));String id=new CalendarSourceTest().article().path("id").asText();
            var original=saved(db);assertEquals(1,api.calls.get());assertEquals("1.0.1",original.path("conversion").path("dictionaryVersion").asText());
            assertTrue(original.path("originalBody").asText().contains("舉辦"));assertEquals("已转换的标题 1",original.path("title").asText());
            assertEquals(2,api.sent.get().size());assertEquals(2,api.sent.get().path("texts").size());assertFalse(api.sent.get().has("images"));
            api.version.set(2);
            assertTrue(service.article(id).block().path("body").asText().startsWith("已转换的正文 1"));
            refresh(service);await(()->api.calls.get()==1&&service.read().block().path("status").asText().equals("ready"));
            var restarted=new CalendarService(db.client,CalendarServiceTest.settings(true),source,new VisionClient(),client);restarted.read().block();
            assertEquals(1,api.calls.get());assertEquals(original.path("conversion"),saved(db).path("conversion"));
            // Parser upgrades also preserve the saved conversion for identical official source text.
            var upgraded=new CalendarSourceTest().article();upgraded.withObject("source").put("adapterVersion","official-html-next");source.value=Mono.just(new CalendarSource.Batch(List.of(upgraded),false));
            refresh(restarted);await(()->restarted.read().block().path("status").asText().equals("ready"));assertEquals(1,api.calls.get());
            var changed=new CalendarSource().parse(CalendarSourceTest.URL,CalendarSourceTest.html(CalendarSourceTest.body()+"<p>官方新增活動。</p>"));
            source.value=Mono.just(new CalendarSource.Batch(List.of(changed),false));refresh(restarted);await(()->restarted.article(id).block().path("body").asText().startsWith("已转换的正文 2"));
            assertEquals(2,api.calls.get());assertEquals("zh-Hans",restarted.article(id).block().path("language").asText());assertEquals(changed.path("source").path("contentHash"),saved(db).path("conversion").path("sourceHash"));
            var failedChange=changed.deepCopy();failedChange.withObject("source").put("contentHash","changed-again");source.value=Mono.just(new CalendarSource.Batch(List.of(failedChange),false));api.status.set(503);
            refresh(restarted);await(()->restarted.read().block().path("status").asText().equals("stale"));
            assertTrue(restarted.article(id).block().path("body").asText().startsWith("已转换的正文 2"));assertEquals(changed.path("source").path("contentHash"),saved(db).path("source").path("contentHash"));
            api.status.set(200);api.version.set(3);refresh(restarted);await(()->restarted.article(id).block().path("body").asText().startsWith("已转换的正文 3"));
        }
    }
    @Test @Timeout(10) void firstFailureKeepsOriginalTextAndRetriesOnTheNextSync()throws Exception{
        try(var api=new Api()){
            api.status.set(503);var db=new AccountArchivesTest();var source=new CalendarServiceTest.Source();var service=new CalendarService(db.client,CalendarServiceTest.settings(true),source,new VisionClient(),api.client());
            service.read().block(Duration.ofSeconds(3));String id=new CalendarSourceTest().article().path("id").asText();
            assertEquals("zh-Hant",service.article(id).block().path("language").asText());assertFalse(GlyphLensClient.ready(saved(db)));
            // An older cached activity still retries after it falls out of the current official listing.
            var other=new CalendarSourceTest().article();other.put("id","1234567890").put("category","information");source.value=Mono.just(new CalendarSource.Batch(List.of(other),false));
            api.status.set(200);refresh(service);await(()->service.article(id).block().path("language").asText().equals("zh-Hans"));assertEquals(2,api.calls.get());
        }
    }
    @Test void malformedResultsCannotBeSavedAndReadsUseOnlyTheStoredSnapshot(){
        var article=new CalendarSourceTest().article();var response=CalendarSource.JSON.createObjectNode();response.put("schemaVersion",1).put("mode","one2one").put("dictionaryVersion","1");response.putArray("texts").add("标题").add("正文 123\n下一段");
        var frozen=GlyphLensClient.freeze(article,response);assertTrue(GlyphLensClient.ready(frozen));assertFalse(article.has("conversion"));
        assertEquals("正文 123\n下一段",new CalendarSource().publicBody(frozen).path("body").asText());assertEquals(article.path("source"),frozen.path("source"));
        for(String key:List.of("schemaVersion","mode","texts","dictionaryVersion")){var invalid=response.deepCopy();invalid.remove(key);assertThrows(IllegalArgumentException.class,()->GlyphLensClient.freeze(article,invalid));}
        response.withArray("texts").set(1,CalendarSource.JSON.getNodeFactory().textNode(""));assertThrows(IllegalArgumentException.class,()->GlyphLensClient.freeze(article,response));
        frozen.withObject("source").put("contentHash","mismatch");assertFalse(GlyphLensClient.ready(frozen));assertEquals("zh-Hant",new CalendarSource().publicBody(frozen).path("language").asText());
    }
}
