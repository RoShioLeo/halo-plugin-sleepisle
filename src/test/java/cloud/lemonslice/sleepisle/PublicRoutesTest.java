package cloud.lemonslice.sleepisle;

import java.lang.reflect.Proxy;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.reactive.server.WebTestClient;
import reactor.core.publisher.Mono;
import run.halo.app.plugin.ReactiveSettingFetcher;

class PublicRoutesTest {
    @Test void canonicalPageIsServedWithoutRedirectLoopAndPrivateArchiveRequiresLogin(){
        var settings=CalendarServiceTest.settings(false);var db=new AccountArchivesTest();var vision=new VisionClient();
        var routes=new PublicRoutes(settings,vision,new Access(null),db.archives,new CalendarService(db.client,settings,new CalendarSource(),vision,CalendarServiceTest.glyphLens()));
        var http=WebTestClient.bindToRouterFunction(routes.sleepIsleWeb()).build();
        http.get().uri("/tools/sleepisle").exchange().expectStatus().isOk();
        http.get().uri("/tools/sleepisle/").exchange().expectStatus().isOk().expectBody(String.class).value(org.assertj.core.api.Assertions::assertThat);
        http.get().uri("/tools/sleepisle/data/example.json").exchange().expectStatus().isOk();
        http.get().uri("/tools/sleepisle/core/account.js").exchange().expectStatus().isOk();
        for(String module:new String[]{"icons.js","archive-sync.js","form-draft.js","recipe-supply-view.js","evolution-view.js","growth-view.js","core/growth.js","core/level-cost.js","core/profile-edits.js","core/preparation.js","core/recipe-supply.js"})
            http.get().uri("/tools/sleepisle/"+module).exchange().expectStatus().isOk().expectHeader().contentType("text/javascript;charset=UTF-8");
        http.get().uri("/tools/sleepisle/planning-worker.js").exchange().expectStatus().isOk().expectHeader().contentType("text/javascript;charset=UTF-8");
        http.get().uri("/tools/sleepisle/manifest.webmanifest").exchange().expectStatus().isOk().expectHeader().contentType("application/manifest+json;charset=UTF-8").expectBody().jsonPath("$.share_target.method").isEqualTo("POST");
        for(String module:new String[]{"pwa.js","share-worker.js","core/share-import.js","core/share-inbox.js","pokemon-batch-view.js","core/capture-recognition.js","capture-gallery.js","core/navigation.js"})
            http.get().uri("/tools/sleepisle/"+module).exchange().expectStatus().isOk().expectHeader().contentType("text/javascript;charset=UTF-8");
        for(String icon:new String[]{"app-192.png","app-512.png","app-maskable.png"})
            http.get().uri("/tools/sleepisle/img/misc/"+icon+"?v=38").exchange().expectStatus().isOk().expectHeader().contentType("image/png");
        http.get().uri("/tools/sleepisle/core/meal-planner.js").exchange().expectStatus().isOk();
        http.get().uri("/tools/sleepisle/calendar-view.js").exchange().expectStatus().isOk();
        http.get().uri("/tools/sleepisle/calendar-admin.js").exchange().expectStatus().isOk();
        http.get().uri("/tools/sleepisle/api/calendar/manage").exchange().expectStatus().isUnauthorized();
        http.put().uri("/tools/sleepisle/api/calendar/manage/12345678").bodyValue("{}").exchange().expectStatus().isUnauthorized();
        http.get().uri("/tools/sleepisle/core/calendar-sync.js").exchange().expectStatus().isOk().expectHeader().contentType("text/javascript;charset=UTF-8");
        http.get().uri("/tools/sleepisle/img/sleepisle-small.svg").exchange().expectStatus().isOk().expectHeader().contentType("image/svg+xml");
        for(String logo:new String[]{"sleepisle-dark.svg","sleepisle-small-dark.svg"})
            http.get().uri("/tools/sleepisle/img/"+logo).exchange().expectStatus().isOk().expectHeader().contentType("image/svg+xml");
        http.get().uri("/tools/sleepisle/api/calendar").exchange().expectStatus().isOk().expectBody().jsonPath("$.events").isArray().jsonPath("$.enabled").isEqualTo(false).jsonPath("$.apiKey").doesNotExist();
        http.get().uri("/tools/sleepisle/api/calendar/12345678").exchange().expectStatus().isNotFound();
        http.post().uri("/tools/sleepisle/api/calendar/refresh").exchange().expectStatus().isUnauthorized();
        http.post().uri("/tools/sleepisle/api/ai/test").contentType(org.springframework.http.MediaType.APPLICATION_JSON).bodyValue("{\"kind\":\"vision\"}").exchange().expectStatus().isUnauthorized();
        http.get().uri("/tools/sleepisle/img/misc/box.png").exchange().expectStatus().isOk().expectHeader().contentType("image/png");
        http.get().uri("/tools/sleepisle/img/island/greengrass.png").exchange().expectStatus().isOk();
        for(String material:new String[]{"candy-gastly.png","item-linking-cord.png"})
            http.get().uri("/tools/sleepisle/img/evolution/"+material).exchange().expectStatus().isOk().expectHeader().contentType("image/png");
        http.get().uri("/tools/sleepisle/data/game-details.json").exchange().expectStatus().isOk();
        http.get().uri("/tools/sleepisle/api/archive").exchange().expectStatus().isUnauthorized();
        http.get().uri("/tools/sleepisle/api/status").exchange().expectStatus().isOk().expectBody().jsonPath("$.authenticated").isEqualTo(false).jsonPath("$.configured").isEqualTo(false).jsonPath("$.apiKey").doesNotExist();
        http.get().uri("/tools/sleepisle/licenses/nitoyon-MIT.txt").exchange().expectStatus().isNotFound();
    }
}
