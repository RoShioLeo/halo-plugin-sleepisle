package cloud.lemonslice.sleepisle;

import static org.junit.jupiter.api.Assertions.*;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.lang.reflect.Proxy;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import reactor.core.publisher.Mono;
import reactor.core.publisher.Sinks;
import run.halo.app.plugin.ReactiveSettingFetcher;

class CalendarServiceTest {
    static GlyphLensClient glyphLens(){return new GlyphLensClient(java.net.URI.create("http://127.0.0.1:1/apis/api.glyphlens.lemonslice.cloud/v1alpha1/convert")){
        @Override public Mono<ObjectNode> convert(ObjectNode article){
            var reply=CalendarSource.JSON.createObjectNode();reply.put("schemaVersion",1).put("mode","one2one").put("dictionaryVersion","fixture");
            reply.putArray("texts").add(article.path("rawTitle").asText()).add(article.path("originalBody").asText());return Mono.just(GlyphLensClient.freeze(article,reply));
        }
    };}
    static ReactiveSettingFetcher settings(boolean enabled){return settings(enabled,6);}
    static ReactiveSettingFetcher settings(boolean enabled,int hours){return (ReactiveSettingFetcher)Proxy.newProxyInstance(CalendarServiceTest.class.getClassLoader(),new Class<?>[]{ReactiveSettingFetcher.class},(proxy,method,args)->
        Mono.just(args[0].equals("calendar")?new CalendarConfig(enabled,false,hours,"",""):VisionConfig.empty()));}
    static class Source extends CalendarSource {
        final AtomicInteger calls=new AtomicInteger();Mono<Batch> value;
        Source(){value=Mono.just(new Batch(List.of(new CalendarSourceTest().article()),false));}
        @Override public Mono<Batch> fetch(CalendarConfig config){calls.incrementAndGet();return value;}
    }
    @Test void calendarIntervalsSupportAWeekAndLongerWithoutChangingTheDefault(){
        assertEquals(6,CalendarConfig.defaults().hours());
        assertEquals(6,new CalendarConfig(true,false,null,"","").hours());
        assertEquals(1,new CalendarConfig(true,false,0,"","").hours());
        assertEquals(168,new CalendarConfig(true,false,168,"","").hours());
        assertEquals(720,new CalendarConfig(true,false,720,"","").hours());
    }
    @Test void manualRefreshCanRunBeforeTheWeeklyAutomaticIntervalIsDue(){
        var db=new AccountArchivesTest();var source=new Source();var service=new CalendarService(db.client,settings(true,168),source,new VisionClient(),CalendarServiceTest.glyphLens());
        service.read().block(Duration.ofSeconds(3));assertEquals(1,source.calls.get());
        ReflectionTestUtils.setField(service,"attempted",Instant.now().minus(Duration.ofHours(48)));
        service.read().block(Duration.ofSeconds(3));assertEquals(1,source.calls.get());
        service.forceRefresh().block(Duration.ofSeconds(3));assertEquals(2,source.calls.get());
    }
    @Test void weeklyAutomaticRefreshRunsOnceTheConfiguredIntervalHasElapsed(){
        var db=new AccountArchivesTest();var source=new Source();var service=new CalendarService(db.client,settings(true,168),source,new VisionClient(),CalendarServiceTest.glyphLens());
        service.read().block(Duration.ofSeconds(3));assertEquals(1,source.calls.get());
        ReflectionTestUtils.setField(service,"attempted",Instant.now().minus(Duration.ofHours(169)));
        service.read().block(Duration.ofSeconds(3));assertEquals(2,source.calls.get());
    }
    @Test void globalCachePersistsAndFailedRefreshPreservesConfirmedDataAcrossRestart(){
        var db=new AccountArchivesTest();var source=new Source();var settings=settings(true);
        var first=new CalendarService(db.client,settings,source,new VisionClient(),CalendarServiceTest.glyphLens()).read().block(Duration.ofSeconds(3));
        assertEquals(1,first.path("events").size());assertFalse(first.path("events").get(0).has("body"));assertTrue(db.rows.containsKey(CalendarService.RESOURCE));
        source.value=Mono.error(new IllegalStateException("offline"));
        var second=new CalendarService(db.client,settings,source,new VisionClient(),CalendarServiceTest.glyphLens()).read().block(Duration.ofSeconds(3));
        assertEquals("stale",second.path("status").asText());assertEquals(1,second.path("events").size());
    }
    @Test void updatedAdapterReplacesOldPeriodsEvenWhenTheOfficialContentIsUnchanged(){
        var db = new AccountArchivesTest();
        var source = new Source();
        var settings = settings(true);
        var fresh = new CalendarSourceTest().article();
        var old = fresh.deepCopy();
        old.withObject("source").put("adapterVersion", "official-html-3");
        old.withArray("periods").addObject().put("id", "p1").put("label", "發放期間")
            .put("startsAt", "2026-11-25T12:00").put("endsAt", "2026-12-12T13:00").put("timeBasis", "local");
        source.value = Mono.just(new CalendarSource.Batch(List.of(old), false));
        var initial = new CalendarService(db.client, settings, source, new VisionClient(), glyphLens());
        assertEquals(2, initial.read().block(Duration.ofSeconds(3)).path("events").get(0).path("periods").size());

        source.value = Mono.just(new CalendarSource.Batch(List.of(fresh), false));
        var updated = new CalendarService(db.client, settings, source, new VisionClient(), glyphLens());
        var event = updated.read().block(Duration.ofSeconds(3)).path("events").get(0);
        assertEquals(fresh.path("source").path("contentHash"), event.path("source").path("contentHash"));
        assertEquals(fresh.path("periods"), event.path("periods"));
        assertEquals("zh-Hans", updated.article(fresh.path("id").asText()).block(Duration.ofSeconds(3)).path("language").asText());

        ReflectionTestUtils.invokeMethod(updated, "replaceIfCurrent", old);
        assertEquals(fresh.path("periods"), updated.read().block(Duration.ofSeconds(3)).path("events").get(0).path("periods"));
    }
    @Test void concurrentVisitorsShareOneRefreshAndTheSamePublishedCache(){
        var db=new AccountArchivesTest();var source=new Source();var sink=Sinks.<CalendarSource.Batch>one();source.value=sink.asMono();
        var service=new CalendarService(db.client,settings(true),source,new VisionClient(),CalendarServiceTest.glyphLens());
        var future=Mono.zip(service.read(),service.read()).toFuture();assertEquals(1,source.calls.get());
        sink.tryEmitValue(new CalendarSource.Batch(List.of(new CalendarSourceTest().article()),false));
        var result=future.join();assertEquals(result.getT1().path("events"),result.getT2().path("events"));assertEquals(1,source.calls.get());
    }
    @Test void disabledCalendarDoesNotFetchAndNoProviderConfigurationIsPublic(){
        var db=new AccountArchivesTest();var source=new Source();var service=new CalendarService(db.client,settings(false),source,new VisionClient(),CalendarServiceTest.glyphLens());
        var result=service.read().block(Duration.ofSeconds(3));assertFalse(result.path("enabled").asBoolean());assertTrue(result.path("events").isEmpty());assertEquals(0,source.calls.get());assertFalse(result.has("apiKey"));assertFalse(result.has("model"));
    }
    @Test void manualRefreshReturnsCachedDataImmediatelyWhileTheOfficialSourceIsSlow(){
        var db=new AccountArchivesTest();var source=new Source();new CalendarService(db.client,settings(true),source,new VisionClient(),CalendarServiceTest.glyphLens()).read().block(Duration.ofSeconds(3));
        var sink=Sinks.<CalendarSource.Batch>one();source.value=sink.asMono();var service=new CalendarService(db.client,settings(true),source,new VisionClient(),CalendarServiceTest.glyphLens());
        var pending=service.forceRefresh().block(Duration.ofSeconds(2));assertEquals("refreshing",pending.path("status").asText());assertEquals(1,pending.path("events").size());
        sink.tryEmitValue(new CalendarSource.Batch(List.of(new CalendarSourceTest().article()),false));assertEquals("ready",service.read().block(Duration.ofSeconds(2)).path("status").asText());
    }
    @Test void articleDetailsOnlyExposeCachedOfficialTextAndRespectTheCalendarSwitch(){
        var db=new AccountArchivesTest();var service=new CalendarService(db.client,settings(true),new Source(),new VisionClient(),CalendarServiceTest.glyphLens());service.read().block(Duration.ofSeconds(3));
        String id=new CalendarSourceTest().article().path("id").asText();var detail=service.article(id).block(Duration.ofSeconds(2));assertFalse(detail.path("body").asText().isBlank());assertFalse(detail.has("times"));assertFalse(detail.has("aiSignature"));
        assertThrows(org.springframework.web.server.ResponseStatusException.class,()->service.article("https://elsewhere.example").block());
        assertThrows(org.springframework.web.server.ResponseStatusException.class,()->service.article("12345678").block());
        assertThrows(org.springframework.web.server.ResponseStatusException.class,()->new CalendarService(db.client,settings(false),new Source(),new VisionClient(),CalendarServiceTest.glyphLens()).article(id).block());
    }
}
