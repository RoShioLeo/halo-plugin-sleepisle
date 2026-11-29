package cloud.lemonslice.sleepisle;

import static org.junit.jupiter.api.Assertions.*;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.time.Duration;
import java.util.concurrent.atomic.AtomicReference;
import java.lang.reflect.Proxy;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;
import reactor.core.publisher.Mono;
import run.halo.app.plugin.ReactiveSettingFetcher;

class CalendarEditsTest {
    static ObjectNode patch(ObjectNode article,long revision){
        var patch=CalendarSource.JSON.createObjectNode();patch.put("revision",revision);patch.put("sourceHash",article.path("source").path("contentHash").asText());patch.put("title","手动修正活动");patch.put("hidden",false);patch.put("overridePeriods",true);
        patch.putArray("periods").addObject().put("label","活动").put("startsAt","2026-12-14T04:00").put("endsAt","2026-12-21T04:00").put("timeBasis","local");return patch;
    }
    @Test void manualCorrectionsSurviveOfficialRefreshAndRestoreDoesNotModifyTheOriginal(){
        var db=new AccountArchivesTest();var source=new CalendarServiceTest.Source();var settings=CalendarServiceTest.settings(true);var service=new CalendarService(db.client,settings,source,new VisionClient(),CalendarServiceTest.glyphLens());
        service.read().block(Duration.ofSeconds(3));var original=new CalendarSourceTest().article();String id=original.path("id").asText();String raw=db.rows.get(CalendarService.RESOURCE).getData().get("payload");
        var managed=service.edit(id,patch(original,0)).block();assertEquals(1,managed.path("revision").asLong());
        var published=service.read().block().path("events").get(0);assertEquals("手动修正活动",published.path("title").asText());assertEquals("2026-12-14T04:00",published.path("periods").get(0).path("startsAt").asText());assertEquals(original.path("bonuses"),published.path("bonuses"));
        assertEquals(raw,db.rows.get(CalendarService.RESOURCE).getData().get("payload"));
        var restarted=new CalendarService(db.client,settings,source,new VisionClient(),CalendarServiceTest.glyphLens());assertEquals("手动修正活动",restarted.read().block().path("events").get(0).path("title").asText());
        var reset=CalendarSource.JSON.createObjectNode().put("revision",1).put("sourceHash",original.path("source").path("contentHash").asText()).put("reset",true);
        restarted.edit(id,reset).block();assertEquals(original.path("title").asText(),restarted.read().block().path("events").get(0).path("title").asText());assertEquals(0,new CalendarEdits(db.client).read().block().path("entries").size());
    }
    @Test void hiddenEventsRemainEditableWithoutLosingTheirCorrectedNameAndDates(){
        var db=new AccountArchivesTest();var service=new CalendarService(db.client,CalendarServiceTest.settings(true),new CalendarServiceTest.Source(),new VisionClient(),CalendarServiceTest.glyphLens());service.read().block();var original=new CalendarSourceTest().article();
        var patch=patch(original,0).put("hidden",true);service.edit(original.path("id").asText(),patch).block();assertTrue(service.read().block().path("events").isEmpty());
        var row=service.management().block().path("events").get(0);assertTrue(row.path("hidden").asBoolean());assertEquals("手动修正活动",row.path("effective").path("title").asText());assertEquals("2026-12-14T04:00",row.path("effective").path("periods").get(0).path("startsAt").asText());
    }
    @Test void invalidAndStaleCorrectionsCannotOverwriteValidData(){
        var db=new AccountArchivesTest();var service=new CalendarService(db.client,CalendarServiceTest.settings(true),new CalendarServiceTest.Source(),new VisionClient(),CalendarServiceTest.glyphLens());service.read().block();var original=new CalendarSourceTest().article();String id=original.path("id").asText();
        var invalid=patch(original,0);((ObjectNode)invalid.path("periods").get(0)).put("endsAt","2026-12-01T04:00");assertThrows(ResponseStatusException.class,()->service.edit(id,invalid).block());assertFalse(db.rows.containsKey(CalendarEdits.RESOURCE));
        var stale=patch(original,0).put("sourceHash","stale");assertEquals(409,assertThrows(ResponseStatusException.class,()->service.edit(id,stale).block()).getStatusCode().value());
        service.edit(id,patch(original,0)).block();assertEquals(409,assertThrows(ResponseStatusException.class,()->service.edit(id,patch(original,0)).block()).getStatusCode().value());
        assertEquals(400,assertThrows(ResponseStatusException.class,()->service.edit(id,patch(original,1).put("source","https://elsewhere.example")).block()).getStatusCode().value());
    }
    @Test void correctionsRespectTheCalendarSwitchAndKeepTheirPrivateMetadataOutOfPublicFeeds(){
        var db=new AccountArchivesTest();var enabled=new AtomicReference<>(true);ReactiveSettingFetcher settings=(ReactiveSettingFetcher)Proxy.newProxyInstance(getClass().getClassLoader(),new Class<?>[]{ReactiveSettingFetcher.class},(proxy,method,args)->Mono.just(args[0].equals("calendar")?new CalendarConfig(enabled.get(),false,6,"",""):VisionConfig.empty()));
        var service=new CalendarService(db.client,settings,new CalendarServiceTest.Source(),new VisionClient(),CalendarServiceTest.glyphLens());service.read().block();var original=new CalendarSourceTest().article();service.edit(original.path("id").asText(),patch(original,0)).block();
        var publicFeed=service.read().block();assertFalse(publicFeed.has("revision"));assertFalse(publicFeed.path("events").get(0).has("updatedAt"));assertFalse(publicFeed.path("events").get(0).has("body"));
        enabled.set(false);assertTrue(service.read().block().path("events").isEmpty());assertEquals(1,service.management().block().path("events").size());
    }
}
