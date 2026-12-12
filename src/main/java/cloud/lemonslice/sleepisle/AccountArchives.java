package cloud.lemonslice.sleepisle;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import org.springframework.beans.BeanUtils;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;
import reactor.core.publisher.Mono;
import run.halo.app.extension.ConfigMap;
import run.halo.app.extension.Metadata;
import run.halo.app.extension.ReactiveExtensionClient;

/** Private documents: the authenticated principal is the only account selector. */
@Component
public final class AccountArchives {
    public record View(String accountId,String accountName,long revision,JsonNode state) {}
    private final ReactiveExtensionClient client;
    private final ObjectMapper mapper=new ObjectMapper();
    private final JsonNode catalog;
    private final JsonNode islands;
    public AccountArchives(ReactiveExtensionClient client) {
        this.client=client;
        try(var stream=new ClassPathResource("web/data/catalog.json",AccountArchives.class.getClassLoader()).getInputStream()) {
            catalog=mapper.readTree(stream);
        }catch(Exception failure){throw new IllegalStateException("图鉴资料未打包",failure);}
        try(var stream=new ClassPathResource("web/data/game-details.json",AccountArchives.class.getClassLoader()).getInputStream()) {
            islands=mapper.readTree(stream).path("islands");
        }catch(Exception failure){throw new IllegalStateException("岛屿资料未打包",failure);}
    }
    static String accountId(Access.Identity actor) {
        if(!actor.authenticated()||actor.name()==null||actor.name().isBlank())
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED,"请登录博客后读取或保存账号存档");
        try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(actor.name().getBytes(StandardCharsets.UTF_8)));}
        catch(Exception failure){throw new IllegalStateException(failure);}
    }
    static String resourceName(Access.Identity actor){return "lemonslice-sleepisle-u-"+accountId(actor);}
    private ConfigMap empty(Access.Identity actor) {
        var resource=new ConfigMap();var metadata=new Metadata();metadata.setName(resourceName(actor));
        metadata.setLabels(Map.of("sleepisle.lemonslice.cloud/archive","true"));resource.setMetadata(metadata);return resource;
    }
    private Mono<ConfigMap> fetch(Access.Identity actor){return client.fetch(ConfigMap.class,resourceName(actor)).defaultIfEmpty(empty(actor));}
    private JsonNode state(ConfigMap resource) {
        var payload=resource.getData()==null?null:resource.getData().get("payload");
        if(payload==null)return null;
        try{return mapper.readTree(payload);}
        catch(Exception failure){throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR,"账号存档读取失败，原数据已保留");}
    }
    private View view(Access.Identity actor,ConfigMap resource) {
        var state=state(resource);return new View(accountId(actor),actor.name(),state==null?0:state.path("revision").asLong(),state);
    }
    public Mono<View> read(Access.Identity actor){return Mono.defer(()->fetch(actor).map(resource->view(actor,resource)));}
    public Mono<View> write(Access.Identity actor,JsonNode request) {
        return Mono.defer(()->{
            if(!accountId(actor).equals(request.path("accountId").asText()))throw conflict("登录账号已变化，请重新载入页面");
            long expected=whole(request.path("expectedRevision"),0,9_007_199_254_740_990L,"存档版本");
            var next=validate(request.path("state"));next.put("revision",expected+1);
            return fetch(actor).flatMap(resource->{
                if(view(actor,resource).revision()!=expected)return Mono.error(conflict("存档已在其他页面或设备更新，请刷新账号存档后重试"));
                var saved=new ConfigMap();var metadata=new Metadata();BeanUtils.copyProperties(resource.getMetadata(),metadata);saved.setMetadata(metadata);
                saved.setData(Map.of("payload",next.toString()));
                var operation=metadata.getVersion()==null?client.create(saved):client.update(saved);
                return operation.map(value->view(actor,value)).onErrorResume(failure->fetch(actor).flatMap(current->
                    !Objects.equals(current.getMetadata().getVersion(),metadata.getVersion())
                        ?Mono.error(conflict("存档已在其他设备更新，请刷新账号存档后重试")):Mono.error(failure)));
            });
        });
    }
    ObjectNode validate(JsonNode input) {
        if(!input.isObject()||!input.path("schemaVersion").isIntegralNumber()||input.path("schemaVersion").asInt()!=1)throw VisionClient.bad("存档格式不受支持");
        var result=mapper.createObjectNode();
        for(String key:Set.of("schemaVersion","panelOverridesVersion","revision","profiles","inventory","inventoryRecordedAt","plans","minimum","currentTeam","settings","favorites","dishType","appliedImports","meals","islandId","islands","week","completedMeal","mealPlanning","plannedMealUses"))
            if(input.has(key))result.set(key,input.get(key));
        if(result.has("panelOverridesVersion"))whole(result.path("panelOverridesVersion"),1,1,"面板数据版本");
        array(result.path("profiles"),500,"宝可梦");var ids=new HashSet<String>();
        for(var p:result.path("profiles")) {
            String id=text(p.path("id"),100,"个体编号");if(!ids.add(id))throw VisionClient.bad("个体编号重复");
            var species=find("pokemon",p.path("speciesId").asText());if(species==null)throw VisionClient.bad("宝可梦种类无效");
            optionalWhole(p,"level",1,100);optionalWhole(p,"skillLevel",1,8);optionalWhole(p,"carry",1,200);optionalWhole(p,"observedFrequency",1,30000);
            whole(p.path("ribbon"),0,4,"缎带");
            if(!p.path("nature").isNull()&&find("natures",p.path("nature").asText())==null)throw VisionClient.bad("性格无效");
            var subs=p.path("subskills");array(subs,5,"副技能");if(subs.size()!=5)throw VisionClient.bad("副技能槽数量无效");
            var seen=new HashSet<String>();for(var sub:subs)if(!sub.isNull()&&(find("subskills",sub.asText())==null||!seen.add(sub.asText())))throw VisionClient.bad("副技能无效或重复");
            var ingredients=p.path("ingredients");array(ingredients,3,"食材槽");if(ingredients.size()!=3)throw VisionClient.bad("食材槽数量无效");
            for(int i=0;i<3;i++)if(!ingredients.get(i).isNull()){
                boolean valid=false;for(var option:species.path("ingredientOptions").path(i))if(option.path("id").asText().equals(ingredients.get(i).asText()))valid=true;
                if(!valid)throw VisionClient.bad("个体食材不在种类候选内");
            }
            if(p.path("nickname").asText().length()>40||p.path("notes").asText().length()>300)throw VisionClient.bad("个体文字过长");
        }
        counts(result.path("inventory"));counts(result.path("minimum"));
        if(result.hasNonNull("inventoryRecordedAt"))instant(result.path("inventoryRecordedAt"),"背包记录时间");
        array(result.path("plans"),30,"预留计划");var planIds=new HashSet<String>();
        for(var plan:result.path("plans")){
            if(!planIds.add(text(plan.path("id"),100,"计划编号"))||find("recipes",plan.path("recipeId").asText())==null)throw VisionClient.bad("预留计划无效或重复");
            whole(plan.path("servings"),1,21,"预留份数");
        }
        array(result.path("currentTeam"),5,"当前队伍");var team=new HashSet<String>();
        for(var id:result.path("currentTeam"))if(!ids.contains(id.asText())||!team.add(id.asText()))throw VisionClient.bad("队伍成员无效或重复");
        array(result.path("favorites"),18,"喜爱树果");for(var id:result.path("favorites"))if(find("berries",id.asText())==null)throw VisionClient.bad("树果无效");
        if(!Set.of("curry","salad","dessert").contains(result.path("dishType").asText()))throw VisionClient.bad("料理类型无效");
        var s=result.path("settings");if(!s.isObject())throw VisionClient.bad("计算条件无效");
        whole(s.path("basePot"),1,1000,"基础锅容量");optionalWhole(s,"actualPot",1,2000);
        whole(s.path("skillBonus"),0,200,"技能扩容");whole(s.path("eventPotBonus"),0,1000,"活动扩容");
        whole(s.path("areaBonus"),0,200,"营地加成");whole(s.path("threshold"),0,100,"留用线");
        decimal(s.path("energyMultiplier"),1,1/0.45+.001);decimal(s.path("collectionHours"),.5,12);
        if(!s.path("recipeLevels").isObject())throw VisionClient.bad("菜谱等级无效");
        s.path("recipeLevels").properties().forEach(entry->{if(find("recipes",entry.getKey())==null)throw VisionClient.bad("菜谱无效");whole(entry.getValue(),1,70,"菜谱等级");});
        if(s.has("teamMode")&&!Set.of("balanced","berries","ingredients").contains(s.path("teamMode").asText()))throw VisionClient.bad("推荐方向无效");
        if(s.has("goPlusEnabled")&&!s.path("goPlusEnabled").isBoolean())throw VisionClient.bad("GO Plus+ 开关无效");
        if(s.has("goPlusLevel"))whole(s.path("goPlusLevel"),1,20,"GO Plus+ 友好度");
        if(s.has("mealStrategy")&&!Set.of("balanced","energy","even","target").contains(s.path("mealStrategy").asText()))throw VisionClient.bad("料理规划策略无效");
        if(s.hasNonNull("mealTargetId")&&find("recipes",text(s.path("mealTargetId"),100,"目标菜谱"))==null)throw VisionClient.bad("目标菜谱无效");
        if(s.has("mealHours")){
            array(s.path("mealHours"),3,"用餐时间");if(s.path("mealHours").size()!=3)throw VisionClient.bad("请设置三个用餐时间");
            var hours=new HashSet<Long>();for(var hour:s.path("mealHours"))if(!hours.add(whole(hour,0,23,"用餐时间")))throw VisionClient.bad("用餐时间不能重复");
        }
        if(result.has("islandId")) {
            var island=findIsland(result.path("islandId").asText());if(island==null)throw VisionClient.bad("小岛无效");
            validateBerries(result.path("favorites"),island);
            var records=result.path("islands");if(!records.isObject()||records.size()>islands.size())throw VisionClient.bad("岛屿资料无效");
            records.properties().forEach(entry->{
                var definition=findIsland(entry.getKey());if(definition==null||!entry.getValue().isObject())throw VisionClient.bad("岛屿资料无效");
                var record=entry.getValue();whole(record.path("areaBonus"),0,200,"岛屿营地加成");validateBerries(record.path("favorites"),definition);
                array(record.path("currentTeam"),5,"岛屿队伍");var members=new HashSet<String>();
                for(var id:record.path("currentTeam"))if(!ids.contains(id.asText())||!members.add(id.asText()))throw VisionClient.bad("岛屿队伍无效或重复");
            });
            var active=records.path(result.path("islandId").asText());
            if(!active.isObject()||active.path("areaBonus").asInt(-1)!=s.path("areaBonus").asInt()||!active.path("favorites").equals(result.path("favorites"))||!active.path("currentTeam").equals(result.path("currentTeam")))throw VisionClient.bad("当前岛屿资料与本周设置不一致");
            var week=result.path("week");
            if(!week.isObject()||!week.path("key").asText().matches("\\d{4}-\\d{2}-\\d{2}")||!Set.of("berry","ingredient","skill").contains(week.path("expertBonus").asText()))throw VisionClient.bad("本周资料无效");
            if(island.path("expert").asBoolean()&&!result.path("favorites").isEmpty()&&!island.path("mainOptions").isEmpty()){
                boolean found=false;for(var id:island.path("mainOptions"))if(id.asText().equals(result.path("favorites").get(0).asText()))found=true;
                if(!found)throw VisionClient.bad("EX 主树果无效");
            }
        }
        array(result.path("appliedImports"),100,"导入记录");for(var id:result.path("appliedImports"))text(id,100,"导入编号");
        array(result.path("meals"),20,"做饭记录");
        if(result.hasNonNull("completedMeal"))instant(result.path("completedMeal"),"餐次标记");
        if(result.hasNonNull("mealPlanning"))validatePlanning(result.path("mealPlanning"));
        if(result.has("plannedMealUses"))validatePlannedMealUses(result.path("plannedMealUses"));
        return result;
    }
    private void validatePlannedMealUses(JsonNode uses){
        array(uses,21,"前餐计划");
        var slots=new HashSet<Instant>();
        for(var use:uses){
            var slot=instant(use.path("slot"),"餐次标记");
            var at=instant(use.path("at"),"料理时间");
            if(at.isBefore(slot)||!slots.add(slot))throw VisionClient.bad("前餐计划时间无效");
            if(use.hasNonNull("currentPlanId"))text(use.path("currentPlanId"),100,"前餐预留编号");
            var used=use.path("used");counts(used);
            if(used.isEmpty())throw VisionClient.bad("前餐用料格式无效");
            for(var value:used)whole(value,1,9999,"前餐用料");
        }
    }
    private void validatePlanning(JsonNode plan){
        if(plan.path("kind").asText().equals("single")){
            int fields=13+(plan.has("slotOffset")?1:0)+(plan.hasNonNull("previousAt")?1:0)+(plan.hasNonNull("forecastAt")?1:0)+(plan.has("selectionMode")?1:0)+(plan.has("manualPreparation")?1:0)+(plan.has("suggested")?1:0);
            if(!plan.isObject()||plan.size()!=fields)throw VisionClient.bad("已保存单餐格式无效");
            if(plan.has("slotOffset"))whole(plan.path("slotOffset"),-840,840,"餐次时区");
            if(plan.has("selectionMode")&&!Set.of("auto","manual").contains(plan.path("selectionMode").asText()))throw VisionClient.bad("选菜模式无效");
            if(plan.has("manualPreparation")&&!plan.path("manualPreparation").isBoolean())throw VisionClient.bad("备餐方式无效");
            if(plan.has("suggested")&&!plan.path("suggested").isBoolean())throw VisionClient.bad("料理建议格式无效");
            text(plan.path("id"),100,"单餐编号");var created=instant(plan.path("createdAt"),"规划时间");var slot=instant(plan.path("slot"),"餐次标记");
            var recipe=plan.path("recipeId").asText();var data=find("recipes",recipe);
            if(!Set.of("mixed-curry","mixed-salad","mixed-dessert").contains(recipe)&&data==null)throw VisionClient.bad("规划料理无效");
            if(plan.hasNonNull("currentPlanId"))text(plan.path("currentPlanId"),100,"规划预留编号");
            if(!plan.has("currentPlanId")||!plan.path("avoidOtherRecipes").isBoolean()||!Set.of("planned","cooked").contains(plan.path("status").asText()))throw VisionClient.bad("单餐条件无效");
            decimal(plan.path("hours"),0,168);whole(plan.path("recipeLevel"),1,70,"菜谱等级");
            if(plan.hasNonNull("forecastAt")){
                var at=instant(plan.path("forecastAt"),"备餐时间");
                if(at.isBefore(created)||at.toEpochMilli()-created.toEpochMilli()>604800000L)throw VisionClient.bad("备餐时间无效");
            }
            if(plan.hasNonNull("previousAt")){
                var at=instant(plan.path("previousAt"),"上一餐时间");
                if(plan.has("forecastAt")||plan.path("hours").asDouble()!=0||at.isBefore(slot)||at.isAfter(created)
                    ||at.toEpochMilli()-slot.toEpochMilli()>=11*3600000L||created.toEpochMilli()-slot.toEpochMilli()>24*3600000L)
                    throw VisionClient.bad("上一餐时间无效");
            }
            long capacity=whole(plan.path("capacity"),1,5000,"已保存锅容量");whole(plan.path("strength"),0,9007199254740991L,"料理收益");
            var used=plan.path("used");counts(used);long quantity=0;for(var value:used)quantity+=value.asLong();
            if(plan.path("status").asText().equals("cooked")&&quantity>capacity)throw VisionClient.bad("已做料理用料超出容量");
            if(data!=null)for(var ingredient:data.path("ingredients"))if(used.path(ingredient.path("id").asText()).asLong()<ingredient.path("quantity").asLong())throw VisionClient.bad("已保存用料缺少主料");
            return;
        }
        if(plan.hasNonNull("kind"))throw VisionClient.bad("已保存规划类型无效");
        if(!plan.isObject()||plan.size()>8)throw VisionClient.bad("已保存规划格式无效");
        var created=instant(plan.path("createdAt"),"规划时间");
        var recipe=plan.path("recipeId").asText();
        if(!Set.of("auto","mixed-curry","mixed-salad","mixed-dessert").contains(recipe)&&find("recipes",recipe)==null)throw VisionClient.bad("规划料理无效");
        if(plan.hasNonNull("currentPlanId"))text(plan.path("currentPlanId"),100,"规划预留编号");
        if(!plan.path("avoidOtherRecipes").isBoolean())throw VisionClient.bad("规划条件无效");
        whole(plan.path("hours"),0,168,"备料时间");
        var times=plan.path("times");array(times,3,"规划餐次");if(times.size()!=3)throw VisionClient.bad("规划需要三餐");
        double previous=-1;var slots=new HashSet<Instant>();
        for(var time:times){
            if(!time.isObject()||time.size()>7)throw VisionClient.bad("规划餐次格式无效");
            decimal(time.path("hours"),0,216);double hours=time.path("hours").asDouble();
            var at=instant(time.path("at"),"用餐时间");var slot=instant(time.path("slot"),"餐次标记");
            if(hours<=previous||Math.abs((at.toEpochMilli()-created.toEpochMilli())/3600000.0-hours)>1e-7||at.isBefore(slot)||at.toEpochMilli()-slot.toEpochMilli()>=36000000||!slots.add(slot))throw VisionClient.bad("规划餐次时间无效");
            text(time.path("label"),2,"餐次名称");
            if(!time.path("sunday").isBoolean()||!time.path("weekChanged").isBoolean())throw VisionClient.bad("规划餐次条件无效");
            previous=hours;
        }
    }
    private static Instant instant(JsonNode value,String label){
        var text=text(value,40,label);try{return Instant.parse(text);}catch(Exception failure){throw VisionClient.bad(label+"无效");}
    }
    private JsonNode find(String kind,String id){for(var entry:catalog.path(kind))if(entry.path("id").asText().equals(id))return entry;return null;}
    private JsonNode findIsland(String id){for(var entry:islands)if(entry.path("id").asText().equals(id))return entry;return null;}
    private void validateBerries(JsonNode values,JsonNode island){
        array(values,3,"岛屿树果");var actual=new HashSet<String>();
        for(var id:values)if(find("berries",id.asText())==null||!actual.add(id.asText()))throw VisionClient.bad("岛屿树果无效或重复");
        if(!island.path("random").asBoolean()){
            var expected=new HashSet<String>();for(var id:island.path("berries"))expected.add(id.asText());
            if(!actual.equals(expected))throw VisionClient.bad("该营地树果为固定值");
        }
    }
    private void counts(JsonNode values){if(!values.isObject()||values.size()>20)throw VisionClient.bad("库存或预留格式无效");values.properties().forEach(entry->{if(find("ingredients",entry.getKey())==null)throw VisionClient.bad("食材无效");whole(entry.getValue(),0,9999,"食材数量");});}
    private static void array(JsonNode value,int max,String label){if(!value.isArray()||value.size()>max)throw VisionClient.bad(label+"数量或格式无效");}
    private static String text(JsonNode value,int max,String label){if(!value.isTextual()||value.asText().isBlank()||value.asText().length()>max)throw VisionClient.bad(label+"无效");return value.asText();}
    private static void optionalWhole(JsonNode node,String key,long min,long max){if(!node.path(key).isNull()&&!node.path(key).isMissingNode())whole(node.path(key),min,max,key);}
    private static long whole(JsonNode node,long min,long max,String label){if(!node.isIntegralNumber()||node.asLong()<min||node.asLong()>max)throw VisionClient.bad(label+"无效");return node.asLong();}
    private static void decimal(JsonNode node,double min,double max){if(!node.isNumber()||!Double.isFinite(node.asDouble())||node.asDouble()<min||node.asDouble()>max)throw VisionClient.bad("计算条件范围无效");}
    static ResponseStatusException conflict(String message){return new ResponseStatusException(HttpStatus.CONFLICT,message);}
}
