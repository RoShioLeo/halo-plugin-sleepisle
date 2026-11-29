package cloud.lemonslice.sleepisle;

import java.lang.reflect.Proxy;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.reactive.server.WebTestClient;
import reactor.core.publisher.Mono;
import run.halo.app.plugin.ReactiveSettingFetcher;

class PublicRoutesTest {
    @Test void canonicalPageIsServedWithoutRedirectLoopAndPrivateArchiveRequiresLogin(){
        var settings=(ReactiveSettingFetcher)Proxy.newProxyInstance(getClass().getClassLoader(),new Class<?>[]{ReactiveSettingFetcher.class},(proxy,method,args)->Mono.just(VisionConfig.empty()));
        var routes=new PublicRoutes(settings,new VisionClient(),new Access(null),new AccountArchivesTest().archives);
        var http=WebTestClient.bindToRouterFunction(routes.sleepIsleWeb()).build();
        http.get().uri("/tools/sleepisle").exchange().expectStatus().isOk();
        http.get().uri("/tools/sleepisle/").exchange().expectStatus().isOk().expectBody(String.class).value(org.assertj.core.api.Assertions::assertThat);
        http.get().uri("/tools/sleepisle/data/example.json").exchange().expectStatus().isOk();
        http.get().uri("/tools/sleepisle/core/account.js").exchange().expectStatus().isOk();
        http.get().uri("/tools/sleepisle/img/misc/box.png").exchange().expectStatus().isOk().expectHeader().contentType("image/png");
        http.get().uri("/tools/sleepisle/img/island/greengrass.png").exchange().expectStatus().isOk();
        http.get().uri("/tools/sleepisle/data/game-details.json").exchange().expectStatus().isOk();
        http.get().uri("/tools/sleepisle/api/archive").exchange().expectStatus().isUnauthorized();
        http.get().uri("/tools/sleepisle/api/status").exchange().expectStatus().isOk().expectBody().jsonPath("$.authenticated").isEqualTo(false).jsonPath("$.configured").isEqualTo(false).jsonPath("$.apiKey").doesNotExist();
        http.get().uri("/tools/sleepisle/licenses/nitoyon-MIT.txt").exchange().expectStatus().isNotFound();
    }
}
