package cloud.lemonslice.sleepisle;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import java.util.Set;
import org.springframework.context.annotation.Bean;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.core.io.buffer.DataBuffer;
import org.springframework.core.io.buffer.DataBufferUtils;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.security.web.server.csrf.CsrfToken;
import org.springframework.stereotype.Component;
import org.springframework.web.reactive.function.BodyInserters;
import org.springframework.web.reactive.function.server.RouterFunction;
import org.springframework.web.reactive.function.server.RouterFunctions;
import org.springframework.web.reactive.function.server.ServerRequest;
import org.springframework.web.reactive.function.server.ServerResponse;
import org.springframework.web.server.ResponseStatusException;
import reactor.core.publisher.Mono;
import run.halo.app.plugin.ReactiveSettingFetcher;

@Component
public final class PublicRoutes {
    private final ReactiveSettingFetcher settings;
    private final VisionClient vision;
    private final Access access;
    private final AccountArchives archives;
    private final CalendarService calendar;
    private final AiConnectionTest aiTests;
    public PublicRoutes(ReactiveSettingFetcher settings,VisionClient vision,Access access,AccountArchives archives,CalendarService calendar){this.settings=settings;this.vision=vision;this.access=access;this.archives=archives;this.calendar=calendar;this.aiTests=new AiConnectionTest(vision);}
    private Mono<VisionConfig> config(){return settings.fetch("vision",VisionConfig.class).defaultIfEmpty(VisionConfig.empty());}
    @Bean public RouterFunction<ServerResponse> sleepIsleWeb() {
        return RouterFunctions.route()
            // Halo may normalize a trailing slash before plugin routing; the absolute <base> supports both forms.
            .GET("/tools/sleepisle",request->file("index.html"))
            .GET("/tools/sleepisle/",request->file("index.html"))
            .GET("/tools/sleepisle/api/status",request->guard(Mono.zip(config(),access.identity()).flatMap(pair->{
                var c=pair.getT1();var actor=pair.getT2();
                return json(Map.of("enabled",c.enabled(),"configured",c.configured(),
                    "canRecognize",actor.authenticated()&&(actor.administrator()||c.allowAuthenticated())&&c.enabled()&&c.configured(),
                    "authenticated",actor.authenticated(),"administrator",actor.administrator(),"hourlyLimit",c.limit(),
                    "maxImages",VisionClient.MAX_IMAGES,"maxBytes",VisionClient.MAX_TOTAL_BYTES));
            })))
            .GET("/tools/sleepisle/api/csrf",this::csrf)
            .POST("/tools/sleepisle/api/ai/test",this::testAi)
            .GET("/tools/sleepisle/api/calendar",request->guard(calendar.read().flatMap(PublicRoutes::calendarJson)))
            .GET("/tools/sleepisle/api/calendar/manage",request->adminCalendar(request,false))
            .PUT("/tools/sleepisle/api/calendar/manage/{id}",request->adminCalendar(request,true))
            .GET("/tools/sleepisle/api/calendar/{id}",request->guard(calendar.article(request.pathVariable("id")).flatMap(PublicRoutes::calendarJson)))
            .POST("/tools/sleepisle/api/calendar/refresh",request->guard(access.identity().flatMap(actor->{
                if(!actor.authenticated())return Mono.error(new ResponseStatusException(org.springframework.http.HttpStatus.UNAUTHORIZED,"请先登录"));
                if(!actor.administrator())return Mono.error(new ResponseStatusException(org.springframework.http.HttpStatus.FORBIDDEN,"需要管理员权限"));
                return calendar.forceRefresh().flatMap(PublicRoutes::calendarJson);
            })))
            .GET("/tools/sleepisle/api/archive",request->guard(access.identity().flatMap(archives::read).flatMap(PublicRoutes::json)))
            .PUT("/tools/sleepisle/api/archive",request->guard(access.identity().flatMap(actor->{
                AccountArchives.accountId(actor);
                return DataBufferUtils.join(request.bodyToFlux(DataBuffer.class),1024*1024).map(buffer->{
                    try{var bytes=new byte[buffer.readableByteCount()];buffer.read(bytes);return vision.decode(bytes);}
                    finally{DataBufferUtils.release(buffer);}
                }).switchIfEmpty(Mono.error(VisionClient.bad("存档内容为空")))
                    .flatMap(body->archives.write(actor,body)).flatMap(PublicRoutes::json);
            })))
            .POST("/tools/sleepisle/api/recognize",request->guard(Mono.zip(config(),access.identity()).flatMap(pair->{
                Access.require(pair.getT2(),pair.getT1());
                return DataBufferUtils.join(request.bodyToFlux(DataBuffer.class),15*1024*1024).map(buffer->{
                    try{var bytes=new byte[buffer.readableByteCount()];buffer.read(bytes);return vision.decode(bytes);}
                    finally{DataBufferUtils.release(buffer);}
                }).switchIfEmpty(Mono.error(VisionClient.bad("请选择截图")))
                .flatMap(body->vision.recognize(pair.getT1(),pair.getT2().name(),body)).flatMap(PublicRoutes::json);
            })))
            .GET("/tools/sleepisle/{*path}",request->file(request.pathVariable("path").replaceFirst("^/","")))
            .build();
    }
    private Mono<ServerResponse> csrf(ServerRequest request) {
        Mono<CsrfToken> token=request.exchange().getAttribute(CsrfToken.class.getName());
        return token==null?json(Map.of("token","","headerName","X-XSRF-TOKEN")):
            token.flatMap(value->json(Map.of("token",value.getToken(),"headerName",value.getHeaderName())));
    }
    private Mono<ServerResponse> adminCalendar(ServerRequest request,boolean write){
        return guard(access.identity().flatMap(actor->{
            if(!actor.authenticated())return Mono.error(new ResponseStatusException(org.springframework.http.HttpStatus.UNAUTHORIZED,"请先登录"));
            if(!actor.administrator())return Mono.error(new ResponseStatusException(org.springframework.http.HttpStatus.FORBIDDEN,"需要管理员权限"));
            if(!write)return calendar.management().flatMap(PublicRoutes::calendarJson);
            return DataBufferUtils.join(request.bodyToFlux(DataBuffer.class),65536).map(buffer->{try{var bytes=new byte[buffer.readableByteCount()];buffer.read(bytes);return vision.decode(bytes);}finally{DataBufferUtils.release(buffer);}})
                .switchIfEmpty(Mono.error(VisionClient.bad("活动修正内容为空"))).flatMap(body->calendar.edit(request.pathVariable("id"),body)).flatMap(PublicRoutes::calendarJson);
        }));
    }
    private Mono<ServerResponse> testAi(ServerRequest request){
        return guard(access.identity().flatMap(actor->{
            if(!actor.authenticated())return Mono.error(new ResponseStatusException(org.springframework.http.HttpStatus.UNAUTHORIZED,"请先登录"));
            if(!actor.administrator())return Mono.error(new ResponseStatusException(org.springframework.http.HttpStatus.FORBIDDEN,"需要管理员权限"));
            return DataBufferUtils.join(request.bodyToFlux(DataBuffer.class),32768).map(buffer->{try{var bytes=new byte[buffer.readableByteCount()];buffer.read(bytes);return vision.decode(bytes);}finally{DataBufferUtils.release(buffer);}})
                .switchIfEmpty(Mono.error(VisionClient.bad("请选择测试类型")))
                .flatMap(body->Mono.zip(config(),settings.fetch("calendar",CalendarConfig.class).defaultIfEmpty(CalendarConfig.defaults()))
                    .flatMap(pair->aiTests.run(actor.name(),AiConnectionTest.resolve(body,pair.getT1(),pair.getT2())))).flatMap(PublicRoutes::json);
        }));
    }
    private Mono<ServerResponse> file(String name) {
        boolean allowed=Set.of("index.html","app.js","icons.js","picker.js","form-draft.js","archive-sync.js","game-view.js","growth-view.js","week-view.js","recipe-supply-view.js","calendar-view.js","calendar-admin.js","styles.css","game-ui.css","design-tokens.css","appearance.js","team-worker.js","planning-worker.js","data/catalog.json","data/game-details.json","data/extra-assets.json","data/example.json","data/assets.json","img/sleepisle.svg","img/sleepisle-dark.svg","img/sleepisle-small.svg","img/sleepisle-small-dark.svg","img/sunday.svg","LICENSE","NOTICE.txt").contains(name)
            ||name.matches("core/[a-z-]+\\.js")
            ||name.matches("img/(pokemon|ingredient|berries|recipe|mainskill|type|misc|island|evolution)/[a-zA-Z0-9_-]+\\.png");
        allowed=allowed||Set.of("manifest.webmanifest","pwa.js","share-worker.js","pokemon-batch-view.js","evolution-view.js","capture-gallery.js").contains(name);
        if(!allowed||name.contains(".."))return ServerResponse.notFound().build();
        Resource resource=new ClassPathResource("web/"+name,PublicRoutes.class.getClassLoader());
        // Optional filesystem resources are enabled only by the local preview launch command.
        String previewRoot=System.getProperty("sleepisle.preview.webRoot");
        if(previewRoot!=null)try{
            Path root=Path.of(previewRoot).toRealPath(),file=root.resolve(name).normalize();
            if(file.startsWith(root)&&Files.isRegularFile(file)&&file.toRealPath().startsWith(root))resource=new FileSystemResource(file);
        }catch(java.io.IOException ignored){/* Keep the packaged resource. */}
        if(!resource.exists())return ServerResponse.notFound().build();
        String mime=name.equals("LICENSE")||name.endsWith(".txt")?"text/plain":name.endsWith(".html")?"text/html":name.endsWith(".css")?"text/css":name.endsWith(".js")?"text/javascript":
            name.endsWith(".webmanifest")?"application/manifest+json":name.endsWith(".json")?"application/json":name.endsWith(".svg")?"image/svg+xml":"image/png";
        var media=MediaType.parseMediaType(mime);
        if(!mime.startsWith("image/"))media=new MediaType(media,StandardCharsets.UTF_8);
        return ServerResponse.ok().contentType(media).cacheControl(CacheControl.noCache())
            .header("X-Content-Type-Options","nosniff").body(BodyInserters.fromResource(resource));
    }
    private static Mono<ServerResponse> json(Object value){return ServerResponse.ok().contentType(MediaType.APPLICATION_JSON).cacheControl(CacheControl.noStore()).bodyValue(value);}
    private static Mono<ServerResponse> calendarJson(com.fasterxml.jackson.databind.JsonNode value){
        // Explicit bytes keep Jackson 2 tree nodes compatible with Halo's Jackson 3 HTTP codecs.
        return ServerResponse.ok().contentType(MediaType.APPLICATION_JSON).cacheControl(CacheControl.noStore()).bodyValue(value.toString().getBytes(StandardCharsets.UTF_8));
    }
    private static Mono<ServerResponse> guard(Mono<ServerResponse> action) {
        return action.onErrorResume(failure->{
            int status=failure instanceof ResponseStatusException error?error.getStatusCode().value():
                failure instanceof org.springframework.core.io.buffer.DataBufferLimitException?413:500;
            String message=failure instanceof ResponseStatusException error?error.getReason():status==413?"截图请求过大":"处理失败，请检查输入或稍后重试";
            return ServerResponse.status(status).contentType(MediaType.APPLICATION_JSON).cacheControl(CacheControl.noStore()).bodyValue(Map.of("message",message==null?"请求失败":message));
        });
    }
}
