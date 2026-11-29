package cloud.lemonslice.sleepisle;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.net.URI;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.reactive.function.client.WebClient;
import reactor.core.publisher.Mono;
import run.halo.app.infra.ExternalUrlSupplier;

/** Converts public official text once when saving; archive reads never call GlyphLens. */
@Component
public class GlyphLensClient {
    private final java.util.function.Supplier<URI> endpoint;
    private final WebClient web=WebClient.builder().codecs(c->c.defaultCodecs().maxInMemorySize(1024*1024)).build();
    @Autowired public GlyphLensClient(ExternalUrlSupplier site){this.endpoint=()->{
        // get() is a relative URI when Halo uses relative permalinks; outbound HTTP needs getRaw().
        var configured=site.getRaw();if(configured==null)throw new IllegalStateException("请配置 Halo 站点地址");
        return URI.create(configured.toExternalForm()).resolve("/apis/api.glyphlens.lemonslice.cloud/v1alpha1/convert");
    };}
    GlyphLensClient(URI endpoint){this.endpoint=()->endpoint;}
    static boolean ready(JsonNode article){
        var conversion=article.path("conversion");
        return conversion.path("schemaVersion").asInt()==1&&conversion.path("sourceHash").isTextual()
            &&!conversion.path("sourceHash").asText().isBlank()&&conversion.path("sourceHash").equals(article.path("source").path("contentHash"))
            &&article.path("displayTitle").isTextual()&&article.path("displayBody").isTextual();
    }
    static ObjectNode retain(ObjectNode fresh,ObjectNode saved){
        var copy=fresh.deepCopy();for(String field:List.of("title","displayTitle","displayBody","conversion"))copy.set(field,saved.get(field).deepCopy());return copy;
    }
    public Mono<ObjectNode> convert(ObjectNode article){
        return Mono.defer(()->{
            String title=article.path("rawTitle").asText(article.path("title").asText());
            String body=article.path("originalBody").asText(article.path("body").asText());
            if(title.codePointCount(0,title.length())+body.codePointCount(0,body.length())>65536)return Mono.error(new IllegalArgumentException("公告文本超出转换限制"));
            var request=CalendarSource.JSON.createObjectNode();request.put("mode","one2one");request.putArray("texts").add(title).add(body);
            return web.post().uri(endpoint.get()).contentType(MediaType.APPLICATION_JSON).bodyValue(request.toString())
                .retrieve().bodyToMono(byte[].class).timeout(Duration.ofSeconds(4)).map(bytes->{
                    try{return freeze(article,CalendarSource.JSON.readTree(bytes));}
                    catch(java.io.IOException failure){throw new IllegalArgumentException("字镜返回格式有误",failure);}
                });
        });
    }
    static ObjectNode freeze(ObjectNode article,JsonNode result){
        var texts=result.path("texts");
        if(result.path("schemaVersion").asInt()!=1||!"one2one".equals(result.path("mode").asText())||!texts.isArray()||texts.size()!=2
            ||!texts.get(0).isTextual()||!texts.get(1).isTextual()||texts.get(0).asText().isBlank()||texts.get(0).asText().length()>2000||texts.get(1).asText().length()>64000
            ||!result.path("dictionaryVersion").isTextual()||result.path("dictionaryVersion").asText().length()>100)
            throw new IllegalArgumentException("字镜返回的公告转换结果不完整");
        String original=article.path("originalBody").asText(article.path("body").asText());
        if(!original.isBlank()&&texts.get(1).asText().isBlank())throw new IllegalArgumentException("字镜未返回公告正文");
        var copy=article.deepCopy();copy.put("displayTitle",texts.get(0).asText());copy.put("displayBody",texts.get(1).asText());
        copy.put("title",texts.get(0).asText().replaceFirst("^[【\\[].*?[】\\]]\\s*",""));
        var provenance=copy.putObject("conversion");provenance.put("schemaVersion",1);provenance.put("sourceHash",article.path("source").path("contentHash").asText());provenance.put("convertedAt",Instant.now().toString());
        for(String field:List.of("dictionaryVersion","dictionaryRevision","lexiconRevision"))if(result.has(field))provenance.set(field,result.get(field).deepCopy());
        return copy;
    }
}
