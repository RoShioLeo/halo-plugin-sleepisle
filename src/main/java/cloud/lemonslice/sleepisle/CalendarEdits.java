package cloud.lemonslice.sleepisle;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Set;
import org.springframework.beans.BeanUtils;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import reactor.core.publisher.Mono;
import run.halo.app.extension.ConfigMap;
import run.halo.app.extension.Metadata;
import run.halo.app.extension.ReactiveExtensionClient;

/** Human corrections live independently of the official/AI cache. */
final class CalendarEdits {
    static final String RESOURCE="lemonslice-sleepisle-calendar-edits";
    private final ReactiveExtensionClient client;
    CalendarEdits(ReactiveExtensionClient client){this.client=client;}
    static ObjectNode empty(){var out=CalendarSource.JSON.createObjectNode();out.put("schemaVersion",1);out.put("revision",0);out.putObject("entries");return out;}
    private static ObjectNode decode(ConfigMap resource){
        if(resource.getMetadata()==null)return empty();
        try{
            String payload=resource.getData()==null?null:resource.getData().get("payload");
            if(payload==null||payload.length()>256000)throw new IllegalArgumentException();
            var out=CalendarSource.JSON.readTree(payload);
            if(!out.isObject()||out.path("schemaVersion").asInt()!=1||!out.path("entries").isObject()||out.path("entries").size()>60||!out.path("revision").isIntegralNumber())throw new IllegalArgumentException();
            return (ObjectNode)out;
        }catch(Exception error){throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,"活动修正暂时无法读取，请稍后重试");}
    }
    Mono<ObjectNode> read(){return client.fetch(ConfigMap.class,RESOURCE).map(CalendarEdits::decode).defaultIfEmpty(empty());}
    static ObjectNode apply(ObjectNode document,ObjectNode article){return apply(document,article,false);}
    static ObjectNode apply(ObjectNode document,ObjectNode article,boolean includeHidden){
        var edit=document.path("entries").path(article.path("id").asText());
        if(edit.path("hidden").asBoolean()&&!includeHidden)return null;
        var out=CalendarSource.publicArticle(article).deepCopy();
        if(edit.isObject()){
            if(!edit.path("title").asText().isBlank())out.put("title",edit.path("title").asText());
            if(edit.path("overridePeriods").asBoolean()){
                var corrected=edit.path("periods");
                out.set("periods",corrected.deepCopy());
                if(out.has("teamRules")){
                    var rules=out.putArray("teamRules");
                    for(var item:article.path("teamRules")){
                        var rule=(ObjectNode)item.deepCopy();
                        int week=rule.path("week").asInt();
                        if(week==0)rule.set("periods",corrected.deepCopy());
                        else if(week<=corrected.size() && corrected.size()==article.path("periods").size())
                            rule.putArray("periods").add(corrected.get(week-1).deepCopy());
                        else continue;
                        rules.add(rule);
                    }
                }
            }
            out.put("extraction","manual");
        }
        return out;
    }
    static ObjectNode validate(JsonNode body){
        if(body==null||!body.isObject())throw VisionClient.bad("活动修正内容不完整");
        Set<String> fields=Set.of("revision","sourceHash","title","hidden","overridePeriods","periods","reset");
        body.fieldNames().forEachRemaining(name->{if(!fields.contains(name))throw VisionClient.bad("活动修正包含未知字段");});
        if(!body.path("revision").isIntegralNumber()||!body.path("revision").canConvertToLong()||body.path("revision").asLong()<0||body.path("revision").asLong()==Long.MAX_VALUE)throw VisionClient.bad("请刷新后重新编辑活动");
        if(body.has("reset")&&!body.path("reset").isBoolean())throw VisionClient.bad("恢复选项无效");
        if(body.path("reset").asBoolean())return null;
        if(!body.path("title").isTextual()||body.path("title").asText().trim().length()>180||!body.path("hidden").isBoolean()||!body.path("overridePeriods").isBoolean())throw VisionClient.bad("请检查活动名称和显示设置");
        var out=CalendarSource.JSON.createObjectNode();out.put("title",body.path("title").asText().trim());out.put("hidden",body.path("hidden").asBoolean());out.put("overridePeriods",body.path("overridePeriods").asBoolean());var periods=out.putArray("periods");
        if(out.path("overridePeriods").asBoolean()){
            if(!body.path("periods").isArray()||body.path("periods").isEmpty()||body.path("periods").size()>16)throw VisionClient.bad("请填写 1 至 16 个活动时段");
            for(var raw:body.path("periods")){
                if(!raw.isObject())throw VisionClient.bad("活动时段无效");
                for(String key:List.of("label","startsAt","endsAt","timeBasis"))if(!raw.path(key).isTextual())throw VisionClient.bad("请完整填写活动时段");
                String basis=raw.path("timeBasis").asText(),label=raw.path("label").asText().trim();
                if(!Set.of("local","utc").contains(basis)||label.isEmpty()||label.length()>50)throw VisionClient.bad("请检查时段名称与时区");
                try{
                    String start=canonicalTime(raw.path("startsAt").asText(),basis),end=canonicalTime(raw.path("endsAt").asText(),basis);
                    Duration duration=basis.equals("local")?Duration.between(LocalDateTime.parse(start),LocalDateTime.parse(end)):Duration.between(Instant.parse(start),Instant.parse(end));
                    if(duration.isNegative()||duration.isZero()||duration.compareTo(Duration.ofDays(400))>0)throw new IllegalArgumentException();
                    periods.addObject().put("id","manual-"+periods.size()).put("label",label).put("startsAt",start).put("endsAt",end).put("timeBasis",basis);
                }catch(RuntimeException error){throw VisionClient.bad("活动结束时间须晚于开始时间，且不超过 400 天");}
            }
        }
        out.put("updatedAt",Instant.now().toString());return out;
    }
    private static String canonicalTime(String value,String basis){
        if(value.length()>30)throw new IllegalArgumentException();
        if(basis.equals("local")){
            if(!value.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}(:[0-9]{2})?"))throw new IllegalArgumentException();
            var time=LocalDateTime.parse(value);if(time.getYear()<2000||time.getYear()>2100)throw new IllegalArgumentException();return time.toString();
        }
        if(!value.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}(:[0-9]{2})?Z"))throw new IllegalArgumentException();var time=OffsetDateTime.parse(value);if(time.getYear()<2000||time.getYear()>2100||!time.getOffset().equals(ZoneOffset.UTC))throw new IllegalArgumentException();return time.toInstant().toString();
    }
    Mono<ObjectNode> write(String id,JsonNode body){
        var edit=validate(body);
        return client.fetch(ConfigMap.class,RESOURCE).defaultIfEmpty(new ConfigMap()).flatMap(existing->{
            var document=decode(existing);
            if(document.path("revision").asLong()!=body.path("revision").asLong())return Mono.error(new ResponseStatusException(HttpStatus.CONFLICT,"活动已被修改，请刷新后重新编辑"));
            var entries=document.withObject("entries");if(edit==null)entries.remove(id);else entries.set(id,edit);
            if(entries.size()>60)return Mono.error(VisionClient.bad("活动修正数量超过上限"));
            document.put("revision",document.path("revision").asLong()+1);
            var saved=new ConfigMap();var metadata=new Metadata();if(existing.getMetadata()!=null)BeanUtils.copyProperties(existing.getMetadata(),metadata);
            metadata.setName(RESOURCE);metadata.setLabels(java.util.Map.of("sleepisle.lemonslice.cloud/calendar-edits","true"));saved.setMetadata(metadata);saved.setData(java.util.Map.of("payload",document.toString()));
            return (metadata.getVersion()==null?client.create(saved):client.update(saved)).thenReturn(document);
        }).onErrorMap(OptimisticLockingFailureException.class,error->new ResponseStatusException(HttpStatus.CONFLICT,"活动已被修改，请刷新后重新编辑"));
    }
}
