package cloud.lemonslice.sleepisle;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.BeanUtils;
import org.springframework.stereotype.Component;
import reactor.core.Disposable;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;
import reactor.util.retry.Retry;
import run.halo.app.extension.ConfigMap;
import run.halo.app.extension.Metadata;
import run.halo.app.extension.ReactiveExtensionClient;
import run.halo.app.plugin.ReactiveSettingFetcher;

/** Shared public-news cache, independent of every player's private archive and recognition quota. */
@Component
public class CalendarService {
    static final String RESOURCE="lemonslice-sleepisle-calendar";
    private static final Logger LOG=LoggerFactory.getLogger(CalendarService.class);
    private final ReactiveExtensionClient client;
    private final ReactiveSettingFetcher settings;
    private final CalendarSource source;
    private final VisionClient vision;
    private volatile ObjectNode snapshot=empty();
    private Mono<Void> loading;
    private volatile Mono<JsonNode> inFlight;
    private volatile Instant attempted=Instant.EPOCH;
    private volatile String settingsSignature="";
    private volatile boolean failed;
    private Disposable poller,aiJob;
    public CalendarService(ReactiveExtensionClient client,ReactiveSettingFetcher settings,CalendarSource source,VisionClient vision){
        this.client=client;this.settings=settings;this.source=source;this.vision=vision;
    }
    static ObjectNode empty(){var node=CalendarSource.JSON.createObjectNode();node.put("schemaVersion",1);node.putArray("articles");return node;}
    private Mono<CalendarConfig> config(){return settings.fetch("calendar",CalendarConfig.class).defaultIfEmpty(CalendarConfig.defaults());}
    private Mono<VisionConfig> aiConfig(){return settings.fetch("vision",VisionConfig.class).defaultIfEmpty(VisionConfig.empty());}
    @PostConstruct void start(){
        poller=Flux.interval(Duration.ofSeconds(2),Duration.ofMinutes(5)).concatMap(tick->read().onErrorResume(error->Mono.empty())).subscribe();
    }
    @PreDestroy void stop(){if(poller!=null)poller.dispose();if(aiJob!=null)aiJob.dispose();}
    private synchronized Mono<Void> load(){
        if(loading==null)loading=client.fetch(ConfigMap.class,RESOURCE).doOnNext(resource->{
            try{
                var data=resource.getData()==null?null:resource.getData().get("payload");
                if(data==null||data.length()>6000000)return;
                var value=CalendarSource.JSON.readTree(data);
                if(value.isObject()&&value.path("schemaVersion").asInt()==1&&value.path("articles").isArray()&&value.path("articles").size()<=60){snapshot=(ObjectNode)value;}
            }catch(Exception ignored){LOG.warn("Calendar cache could not be decoded; keeping the in-memory data");}
        }).then().onErrorResume(error->Mono.empty()).cache();
        return loading;
    }
    public Mono<JsonNode> read(){
        return load().then(config()).flatMap(config->{
            if(!config.active()){if(aiJob!=null)aiJob.dispose();return Mono.just(view(false,"disabled"));}
            boolean due=Duration.between(attempted,Instant.now()).compareTo(Duration.ofHours(config.hours()))>=0||!settingsSignature.equals(config.signature());
            if(due){
                var refresh=refresh(config);
                if(snapshot.withArray("articles").isEmpty())return refresh.timeout(Duration.ofSeconds(28),Mono.fromSupplier(()->view(true,"refreshing")));
                refresh.subscribe(ignored->{},error->{});
            }
            var pending=inFlight;
            if(snapshot.withArray("articles").isEmpty()&&pending!=null)return pending.timeout(Duration.ofSeconds(28),Mono.fromSupplier(()->view(true,"refreshing")));
            return Mono.just(view(true,failed?"stale":inFlight==null?"ready":"refreshing"));
        });
    }
    public Mono<JsonNode> forceRefresh(){
        return load().then(config()).flatMap(config->{
            if(!config.active())return Mono.just(view(false,"disabled"));
            var refresh=refresh(config);
            if(snapshot.withArray("articles").isEmpty())return refresh.timeout(Duration.ofSeconds(28),Mono.fromSupplier(()->view(true,"refreshing")));
            refresh.subscribe(ignored->{},error->{});
            return Mono.just(view(true,inFlight==null?(failed?"stale":"ready"):"refreshing"));
        });
    }
    public Mono<JsonNode> article(String id){
        if(id==null||!id.matches("[0-9]{8,80}"))return Mono.error(new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.NOT_FOUND));
        return load().then(config()).flatMap(config->{
            if(config.active())for(var article:snapshot.path("articles"))if(article.isObject()&&id.equals(article.path("id").asText())&&CalendarSource.articleUrl(article.path("source").path("url").asText())!=null)return Mono.just((JsonNode)CalendarSource.publicBody((ObjectNode)article));
            return Mono.error(new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.NOT_FOUND,"公告暂不可用"));
        });
    }
    private synchronized Mono<JsonNode> refresh(CalendarConfig config){
        if(inFlight!=null)return inFlight;
        if(Duration.between(attempted,Instant.now()).getSeconds()<60)return Mono.just(view(true,failed?"stale":"ready"));
        attempted=Instant.now();settingsSignature=config.signature();
        inFlight=Mono.defer(()->source.fetch(config)).flatMap(batch->{
            var articles=new LinkedHashMap<String,ObjectNode>();
            for(var old:snapshot.path("articles"))if(old.isObject())articles.put(old.path("id").asText(),(ObjectNode)old);
            for(var fresh:batch.articles()){
                var old=articles.get(fresh.path("id").asText());
                if(old!=null&&old.path("source").path("contentHash").equals(fresh.path("source").path("contentHash"))&&old.path("source").path("adapterVersion").equals(fresh.path("source").path("adapterVersion"))){
                    var retained=old.deepCopy();retained.withObject("source").put("checkedAt",fresh.path("source").path("checkedAt").asText());articles.put(fresh.path("id").asText(),retained);
                }else articles.put(fresh.path("id").asText(),fresh);
            }
            var next=empty();next.put("updatedAt",Instant.now().toString());next.put("partial",batch.partial());
            articles.values().stream().sorted(Comparator.comparing((ObjectNode a)->a.path("source").path("publishedAt").asText(a.path("source").path("checkedAt").asText())).reversed()).limit(60).forEach(next.withArray("articles")::add);
            snapshot=next;failed=batch.partial();
            return persist().onErrorResume(error->{LOG.warn("Calendar cache persistence is temporarily unavailable");return Mono.empty();})
                .thenReturn((JsonNode)view(true,batch.partial()?"stale":"ready")).doOnSuccess(value->startAi());
        }).onErrorResume(error->{failed=true;LOG.warn("Official calendar refresh failed; preserving the last successful cache");return Mono.just(view(true,"stale"));})
            .doFinally(signal->{synchronized(this){inFlight=null;}}).cache();
        return inFlight;
    }
    private Mono<Void> persist(){
        return Mono.defer(()->client.fetch(ConfigMap.class,RESOURCE).defaultIfEmpty(new ConfigMap()).flatMap(existing->{
            var saved=new ConfigMap();var metadata=new Metadata();if(existing.getMetadata()!=null)BeanUtils.copyProperties(existing.getMetadata(),metadata);
            metadata.setName(RESOURCE);metadata.setLabels(Map.of("sleepisle.lemonslice.cloud/calendar","true"));saved.setMetadata(metadata);saved.setData(Map.of("payload",snapshot.toString()));
            return metadata.getVersion()==null?client.create(saved):client.update(saved);
        }).then()).retryWhen(Retry.backoff(2,Duration.ofMillis(60)).filter(error->error instanceof org.springframework.dao.OptimisticLockingFailureException));
    }
    private synchronized void startAi(){
        if(aiJob!=null&&!aiJob.isDisposed())return;
        aiJob=Mono.zip(config(),aiConfig()).flatMapMany(pair->{
            var config=pair.getT1();var provider=pair.getT2();if(!config.active()||!config.ai()||!provider.configured())return Flux.<ObjectNode>empty();
            String model=config.model()==null||config.model().isBlank()?provider.model():config.model().trim();
            var effective=new VisionConfig(true,provider.baseUrl(),model,provider.apiKey(),provider.jsonMode(),false,provider.hourlyLimit());
            String signature=CalendarSource.hash("calendar-1:"+provider.baseUrl()+":"+model);
            var pending=new ArrayList<ObjectNode>();
            for(var article:snapshot.path("articles"))if(article.isObject()&&!signature.equals(article.path("aiSignature").asText())&&recent(article))pending.add((ObjectNode)article);
            return Flux.fromIterable(pending).take(8).concatMap(article->vision.organizeCalendar(effective,article)
                .map(result->{var enriched=source.enrich(article,result);enriched.put("aiSignature",signature);return enriched;})
                .doOnNext(this::replaceIfCurrent).onErrorResume(error->{LOG.warn("Calendar AI enrichment failed; preserving official dates and the original notice");return Mono.empty();}));
        }).then(Mono.defer(this::persist)).onErrorResume(error->Mono.empty()).subscribe();
    }
    private static boolean recent(JsonNode article){
        try{return Instant.parse(article.path("source").path("publishedAt").asText()).isAfter(Instant.now().minus(Duration.ofDays(90)));}
        catch(RuntimeException ignored){return true;}
    }
    private synchronized void replaceIfCurrent(ObjectNode article){
        var next=snapshot.deepCopy();var rows=next.withArray("articles");
        for(int i=0;i<rows.size();i++)if(rows.get(i).path("id").equals(article.path("id"))&&rows.get(i).path("source").path("contentHash").equals(article.path("source").path("contentHash"))){rows.set(i,article);next.put("updatedAt",Instant.now().toString());snapshot=next;return;}
    }
    private ObjectNode view(boolean enabled,String status){
        var result=CalendarSource.JSON.createObjectNode();result.put("schemaVersion",1);result.put("enabled",enabled);result.put("status",status);
        result.put("updatedAt",snapshot.path("updatedAt").asText(""));result.put("source","https://www.pokemonsleep.net/zh/news/");var events=result.putArray("events");
        if(enabled)for(var article:snapshot.path("articles"))if(article.isObject()&&CalendarSource.articleUrl(article.path("source").path("url").asText())!=null)events.add(CalendarSource.publicArticle((ObjectNode)article));
        return result;
    }
}
