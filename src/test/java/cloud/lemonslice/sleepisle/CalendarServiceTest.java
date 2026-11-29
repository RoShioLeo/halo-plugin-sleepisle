package cloud.lemonslice.sleepisle;

import static org.junit.jupiter.api.Assertions.*;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.lang.reflect.Proxy;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import reactor.core.publisher.Mono;
import reactor.core.publisher.Sinks;
import run.halo.app.plugin.ReactiveSettingFetcher;

class CalendarServiceTest {
    static ReactiveSettingFetcher settings(boolean enabled){return (ReactiveSettingFetcher)Proxy.newProxyInstance(CalendarServiceTest.class.getClassLoader(),new Class<?>[]{ReactiveSettingFetcher.class},(proxy,method,args)->
        Mono.just(args[0].equals("calendar")?new CalendarConfig(enabled,false,6,"",""):VisionConfig.empty()));}
    static class Source extends CalendarSource {
        final AtomicInteger calls=new AtomicInteger();Mono<Batch> value;
        Source(){value=Mono.just(new Batch(List.of(new CalendarSourceTest().article()),false));}
        @Override public Mono<Batch> fetch(CalendarConfig config){calls.incrementAndGet();return value;}
    }
    @Test void globalCachePersistsAndFailedRefreshPreservesConfirmedDataAcrossRestart(){
        var db=new AccountArchivesTest();var source=new Source();var settings=settings(true);
        var first=new CalendarService(db.client,settings,source,new VisionClient()).read().block(Duration.ofSeconds(3));
        assertEquals(1,first.path("events").size());assertFalse(first.path("events").get(0).has("body"));assertTrue(db.rows.containsKey(CalendarService.RESOURCE));
        source.value=Mono.error(new IllegalStateException("offline"));
        var second=new CalendarService(db.client,settings,source,new VisionClient()).read().block(Duration.ofSeconds(3));
        assertEquals("stale",second.path("status").asText());assertEquals(1,second.path("events").size());
    }
    @Test void concurrentVisitorsShareOneRefreshAndTheSamePublishedCache(){
        var db=new AccountArchivesTest();var source=new Source();var sink=Sinks.<CalendarSource.Batch>one();source.value=sink.asMono();
        var service=new CalendarService(db.client,settings(true),source,new VisionClient());
        var future=Mono.zip(service.read(),service.read()).toFuture();assertEquals(1,source.calls.get());
        sink.tryEmitValue(new CalendarSource.Batch(List.of(new CalendarSourceTest().article()),false));
        var result=future.join();assertEquals(result.getT1().path("events"),result.getT2().path("events"));assertEquals(1,source.calls.get());
    }
    @Test void disabledCalendarDoesNotFetchAndNoProviderConfigurationIsPublic(){
        var db=new AccountArchivesTest();var source=new Source();var service=new CalendarService(db.client,settings(false),source,new VisionClient());
        var result=service.read().block(Duration.ofSeconds(3));assertFalse(result.path("enabled").asBoolean());assertTrue(result.path("events").isEmpty());assertEquals(0,source.calls.get());assertFalse(result.has("apiKey"));assertFalse(result.has("model"));
    }
    @Test void manualRefreshReturnsCachedDataImmediatelyWhileTheOfficialSourceIsSlow(){
        var db=new AccountArchivesTest();var source=new Source();new CalendarService(db.client,settings(true),source,new VisionClient()).read().block(Duration.ofSeconds(3));
        var sink=Sinks.<CalendarSource.Batch>one();source.value=sink.asMono();var service=new CalendarService(db.client,settings(true),source,new VisionClient());
        var pending=service.forceRefresh().block(Duration.ofSeconds(2));assertEquals("refreshing",pending.path("status").asText());assertEquals(1,pending.path("events").size());
        sink.tryEmitValue(new CalendarSource.Batch(List.of(new CalendarSourceTest().article()),false));assertEquals("ready",service.read().block(Duration.ofSeconds(2)).path("status").asText());
    }
    @Test void articleDetailsOnlyExposeCachedOfficialTextAndRespectTheCalendarSwitch(){
        var db=new AccountArchivesTest();var service=new CalendarService(db.client,settings(true),new Source(),new VisionClient());service.read().block(Duration.ofSeconds(3));
        String id=new CalendarSourceTest().article().path("id").asText();var detail=service.article(id).block(Duration.ofSeconds(2));assertFalse(detail.path("body").asText().isBlank());assertFalse(detail.has("times"));assertFalse(detail.has("aiSignature"));
        assertThrows(org.springframework.web.server.ResponseStatusException.class,()->service.article("https://elsewhere.example").block());
        assertThrows(org.springframework.web.server.ResponseStatusException.class,()->service.article("12345678").block());
        assertThrows(org.springframework.web.server.ResponseStatusException.class,()->new CalendarService(db.client,settings(false),new Source(),new VisionClient()).article(id).block());
    }
}
