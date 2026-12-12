package cloud.lemonslice.sleepisle;

import static org.junit.jupiter.api.Assertions.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.nio.file.Files;
import java.nio.file.Path;
import java.lang.reflect.Proxy;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.Test;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.web.server.ResponseStatusException;
import reactor.core.publisher.Mono;
import run.halo.app.extension.ConfigMap;
import run.halo.app.extension.ReactiveExtensionClient;

class AccountArchivesTest {
    final ObjectMapper mapper=new ObjectMapper();
    final ReactiveExtensionClient client;
    final Map<String,ConfigMap> rows=new java.util.concurrent.ConcurrentHashMap<>();final AtomicLong versions=new AtomicLong();
    final AccountArchives archives;
    final Access.Identity alice=new Access.Identity("alice",true,false),bob=new Access.Identity("bob",true,false);
    AccountArchivesTest(){
        client=(ReactiveExtensionClient)Proxy.newProxyInstance(getClass().getClassLoader(),new Class<?>[]{ReactiveExtensionClient.class},(proxy,method,args)->{
            if(method.getName().equals("fetch"))return Mono.justOrEmpty(copy(rows.get((String)args[1])));
            if(method.getName().equals("create")){ConfigMap row=(ConfigMap)args[0];if(rows.containsKey(row.getMetadata().getName()))return Mono.error(new OptimisticLockingFailureException("exists"));return save(row);}
            if(method.getName().equals("update")){ConfigMap row=(ConfigMap)args[0];var current=rows.get(row.getMetadata().getName());if(current==null||!current.getMetadata().getVersion().equals(row.getMetadata().getVersion()))return Mono.error(new OptimisticLockingFailureException("changed"));return save(row);}
            throw new UnsupportedOperationException(method.getName());
        });
        archives=new AccountArchives(client);
    }
    ConfigMap copy(ConfigMap row){return row==null?null:mapper.convertValue(row,ConfigMap.class);}
    Mono<ConfigMap> save(ConfigMap row){var saved=copy(row);saved.getMetadata().setVersion(versions.incrementAndGet());rows.put(saved.getMetadata().getName(),saved);return Mono.just(copy(saved));}
    ObjectNode initial()throws Exception{return (ObjectNode)mapper.readTree(Files.readString(Path.of("tests/account-state.json")));}
    ObjectNode request(Access.Identity actor,long revision,ObjectNode state){var result=mapper.createObjectNode();result.put("accountId",AccountArchives.accountId(actor));result.put("expectedRevision",revision);result.set("state",state);return result;}
    @Test void panelOverrideVersionIsOptionalAndSurvivesAccountSaves()throws Exception{
        var legacy=initial();
        assertFalse(archives.validate(legacy).has("panelOverridesVersion"));
        var updated=legacy.deepCopy().put("panelOverridesVersion",1);
        archives.write(alice,request(alice,0,updated)).block();
        assertEquals(1,archives.read(alice).block().state().path("panelOverridesVersion").asInt());
        assertThrows(ResponseStatusException.class,()->archives.validate(updated.deepCopy().put("panelOverridesVersion",2)));
        assertThrows(ResponseStatusException.class,()->archives.validate(updated.deepCopy().put("panelOverridesVersion","1")));
    }
    @Test void usersHavePrivateDocumentsSelectedOnlyByPrincipal()throws Exception{
        assertNull(archives.read(alice).block().state());var state=initial();state.putObject("inventory").put("tail",4);
        var saved=archives.write(alice,request(alice,0,state)).block();assertEquals(1,saved.revision());assertEquals(4,saved.state().path("inventory").path("tail").asInt());
        assertNull(archives.read(bob).block().state());
        var forged=request(alice,0,state);assertEquals(409,assertThrows(ResponseStatusException.class,()->archives.write(bob,forged).block()).getStatusCode().value());
        archives.write(bob,request(bob,0,initial())).block();assertEquals(2,rows.size());assertEquals(4,archives.read(alice).block().state().path("inventory").path("tail").asInt());
        assertFalse(AccountArchives.resourceName(alice).contains("alice"));
    }
    @Test void anonymousCannotReadOrWriteAndStaleRevisionCannotOverwrite()throws Exception{
        var anonymous=new Access.Identity("",false,false);assertEquals(401,assertThrows(ResponseStatusException.class,()->archives.read(anonymous).block()).getStatusCode().value());
        var first=request(alice,0,initial());archives.write(alice,first).block();
        assertEquals(409,assertThrows(ResponseStatusException.class,()->archives.write(alice,first).block()).getStatusCode().value());assertEquals(1,archives.read(alice).block().revision());
    }
    @Test void invalidArchiveNeverReplacesCurrentDocument()throws Exception{
        var wrongVersion=initial();wrongVersion.put("schemaVersion","1");assertThrows(ResponseStatusException.class,()->archives.validate(wrongVersion));
        archives.write(alice,request(alice,0,initial())).block();var invalid=initial();invalid.putObject("inventory").put("tail",-1);
        assertEquals(400,assertThrows(ResponseStatusException.class,()->archives.write(alice,request(alice,1,invalid)).block()).getStatusCode().value());assertEquals(1,archives.read(alice).block().revision());
        var bad=initial();bad.withArray("profiles").add(mapper.readTree(Files.readString(Path.of("web/data/example.json"))));assertThrows(ResponseStatusException.class,()->archives.validate(bad));
        var valid=initial();var p=(ObjectNode)mapper.readTree(Files.readString(Path.of("web/data/example.json")));p.put("id","my-mon");p.put("nickname","");p.put("notes","");valid.withArray("profiles").add(p);assertDoesNotThrow(()->archives.validate(valid));
    }
    ObjectNode islandState()throws Exception{
        var state=initial();state.put("islandId","cyan");state.putArray("favorites").add("oran").add("pamtre").add("pecha");
        ((ObjectNode)state.path("settings")).put("areaBonus",35).put("teamMode","ingredients");
        state.putObject("week").put("key","2026-11-23").put("expertBonus","berry");
        var island=state.putObject("islands").putObject("cyan");island.put("areaBonus",35);island.putArray("favorites").add("oran").add("pamtre").add("pecha");island.putArray("currentTeam");return state;
    }
    @Test void islandPreferencesAndRecipeLevelsSurviveAccountRoundTrip()throws Exception{
        var state=islandState();((ObjectNode)state.path("settings").path("recipeLevels")).put("FANCY_APPLE_CURRY",23);
        archives.write(alice,request(alice,0,state)).block();var saved=archives.read(alice).block().state();
        assertEquals("cyan",saved.path("islandId").asText());assertEquals(35,saved.path("islands").path("cyan").path("areaBonus").asInt());assertEquals(23,saved.path("settings").path("recipeLevels").path("FANCY_APPLE_CURRY").asInt());assertEquals("ingredients",saved.path("settings").path("teamMode").asText());assertNull(archives.read(bob).block().state());
    }
    @Test void invalidIslandPresetsAndDanglingTeamsAreRejected()throws Exception{
        var unknown=islandState();unknown.put("islandId","unknown");assertThrows(ResponseStatusException.class,()->archives.validate(unknown));
        var fixed=islandState();fixed.withArray("favorites").removeAll().add("leppa");assertThrows(ResponseStatusException.class,()->archives.validate(fixed));
        var badTeam=islandState();((ObjectNode)badTeam.path("islands").path("cyan")).withArray("currentTeam").add("someone-elses-pokemon");assertThrows(ResponseStatusException.class,()->archives.validate(badTeam));
        var inconsistent=islandState();((ObjectNode)inconsistent.path("islands").path("cyan")).put("areaBonus",50);assertThrows(ResponseStatusException.class,()->archives.validate(inconsistent));
    }
    @Test void mealSchedulePersistsPerAccountAndRejectsInvalidHours()throws Exception{
        var state=initial();((ObjectNode)state.path("settings")).putArray("mealHours").add(8).add(13).add(19);
        archives.write(alice,request(alice,0,state)).block();assertEquals(13,archives.read(alice).block().state().path("settings").path("mealHours").get(1).asInt());
        var invalid=initial();((ObjectNode)invalid.path("settings")).putArray("mealHours").add(8).add(8).add(19);assertThrows(ResponseStatusException.class,()->archives.validate(invalid));
        ((ObjectNode)invalid.path("settings")).putArray("mealHours").add(8).add(13).add(24);assertThrows(ResponseStatusException.class,()->archives.validate(invalid));
        assertNull(archives.read(bob).block().state());
    }
    @Test void savedPlanningAndCompletedMealRoundTripWithThePrivateAccount()throws Exception{
        var state=initial();state.put("completedMeal","2026-11-29T04:00:00.000Z");
        var plan=state.putObject("mealPlanning");plan.put("createdAt","2026-11-29T08:00:00.000Z").put("recipeId","auto").putNull("currentPlanId").put("avoidOtherRecipes",true).put("hours",0);
        var times=plan.putArray("times");
        times.addObject().put("hours",0).put("at","2026-11-29T08:00:00.000Z").put("slot","2026-11-29T04:00:00.000Z").put("label","早餐").put("sunday",true).put("weekChanged",false);
        times.addObject().put("hours",5).put("at","2026-11-29T13:00:00.000Z").put("slot","2026-11-29T12:00:00.000Z").put("label","午餐").put("sunday",true).put("weekChanged",false);
        times.addObject().put("hours",11).put("at","2026-11-29T19:00:00.000Z").put("slot","2026-11-29T18:00:00.000Z").put("label","晚餐").put("sunday",true).put("weekChanged",false);
        archives.write(alice,request(alice,0,state)).block();var saved=archives.read(alice).block().state();
        assertEquals(plan,saved.path("mealPlanning"));assertEquals(state.path("completedMeal"),saved.path("completedMeal"));assertNull(archives.read(bob).block().state());
        var invalid=state.deepCopy();((ObjectNode)invalid.path("mealPlanning").path("times").get(1)).put("hours",0);
        assertThrows(ResponseStatusException.class,()->archives.validate(invalid));
        var badRecipe=state.deepCopy();((ObjectNode)badRecipe.path("mealPlanning")).put("recipeId","unknown");
        assertThrows(ResponseStatusException.class,()->archives.validate(badRecipe));
        var badSlot=state.deepCopy();badSlot.put("completedMeal","bad");assertThrows(ResponseStatusException.class,()->archives.validate(badSlot));
    }
    @Test void automaticSelectionAndGoPlusRoundTripWithLegacyCompatibility()throws Exception{
        var state=initial();var plan=state.putObject("mealPlanning");
        plan.put("kind","single").put("id","auto-meal").put("createdAt","2026-12-02T00:00:00.000Z").put("slot","2026-12-01T20:00:00.000Z")
            .put("recipeId","FANCY_APPLE_CURRY").putNull("currentPlanId").put("avoidOtherRecipes",true).put("hours",0).put("status","planned")
            .put("recipeLevel",1).put("capacity",15).put("strength",1500).put("selectionMode","auto");
        plan.putObject("used").put("apple",7).put("milk",8);
        ((ObjectNode)state.path("settings")).put("goPlusEnabled",true).put("goPlusLevel",20);
        archives.write(alice,request(alice,0,state)).block();var saved=archives.read(alice).block().state();
        assertEquals(plan,saved.path("mealPlanning"));assertEquals(state.path("settings"),saved.path("settings"));
        for(String mode:new String[]{"auto","manual"}){var valid=state.deepCopy();((ObjectNode)valid.path("mealPlanning")).put("selectionMode",mode);assertDoesNotThrow(()->archives.validate(valid));}
        var legacy=state.deepCopy();((ObjectNode)legacy.path("mealPlanning")).remove("selectionMode");((ObjectNode)legacy.path("settings")).remove(java.util.List.of("goPlusEnabled","goPlusLevel"));assertDoesNotThrow(()->archives.validate(legacy));
        for(int level:new int[]{0,21}){var bad=state.deepCopy();((ObjectNode)bad.path("settings")).put("goPlusLevel",level);assertThrows(ResponseStatusException.class,()->archives.validate(bad));}
        var badMode=state.deepCopy();((ObjectNode)badMode.path("mealPlanning")).put("selectionMode","bad");assertThrows(ResponseStatusException.class,()->archives.validate(badMode));
        var badToggle=state.deepCopy();((ObjectNode)badToggle.path("settings")).put("goPlusEnabled","true");assertThrows(ResponseStatusException.class,()->archives.validate(badToggle));
        var training=state.deepCopy();var settings=(ObjectNode)training.path("settings");
        settings.put("mealStrategy","target").put("mealTargetId","FANCY_APPLE_CURRY");
        assertEquals(settings,archives.validate(training).path("settings"));
        settings.put("mealTargetId","unknown");assertThrows(ResponseStatusException.class,()->archives.validate(training));
        settings.putNull("mealTargetId").put("mealStrategy","unknown");assertThrows(ResponseStatusException.class,()->archives.validate(training));
    }
    @Test void fixedSingleMealRoundTripsAndRejectsMalformedAllocations()throws Exception{
        var state=initial();var plan=state.putObject("mealPlanning");
        state.put("inventoryRecordedAt","2026-11-29T22:30:00.000Z");
        plan.put("kind","single").put("id","meal-1").put("createdAt","2026-11-30T00:00:00.000Z").put("slot","2026-11-29T20:00:00.000Z")
            .put("recipeId","FANCY_APPLE_CURRY").putNull("currentPlanId").put("avoidOtherRecipes",true).put("hours",0).put("status","planned")
            .put("recipeLevel",23).put("capacity",15).put("strength",1500);
        plan.putObject("used").put("apple",7).put("milk",8);
        plan.put("forecastAt","2026-11-30T00:30:00.000Z").put("hours",0.5).put("suggested",true);
        archives.write(alice,request(alice,0,state)).block();
        var saved=archives.read(alice).block().state();
        assertEquals(plan,saved.path("mealPlanning"));
        assertEquals(state.path("inventoryRecordedAt"),saved.path("inventoryRecordedAt"));
        assertNull(archives.read(bob).block().state());
        var invalidTime=state.deepCopy().put("inventoryRecordedAt","bad");
        assertThrows(ResponseStatusException.class,()->archives.validate(invalidTime));
        var manual=state.deepCopy();
        ((ObjectNode)manual.path("mealPlanning")).put("manualPreparation",true).put("hours",0).remove("forecastAt");
        assertTrue(archives.validate(manual).path("mealPlanning").path("manualPreparation").asBoolean());
        var late=manual.deepCopy();
        var latePlan=(ObjectNode)late.path("mealPlanning");
        latePlan.put("slotOffset",-480).put("previousAt","2026-11-30T02:50:00.000Z").put("createdAt","2026-11-30T04:15:00.000Z");
        assertEquals(latePlan,archives.validate(late).path("mealPlanning"));
        latePlan.put("slotOffset",841);
        assertThrows(ResponseStatusException.class,()->archives.validate(late));
        latePlan.put("slotOffset",-480);
        for(String invalid:new String[]{"bad","2026-11-29T19:00:00.000Z","2026-11-30T06:00:00.000Z"}){
            var bad=late.deepCopy();((ObjectNode)bad.path("mealPlanning")).put("previousAt",invalid);
            assertThrows(ResponseStatusException.class,()->archives.validate(bad));
        }
        latePlan.put("hours",1);
        assertThrows(ResponseStatusException.class,()->archives.validate(late));
        latePlan.put("hours",0).put("forecastAt","2026-11-30T04:30:00.000Z");
        assertThrows(ResponseStatusException.class,()->archives.validate(late));
        for(String key:new String[]{"status","slot","recipeId","forecastAt","suggested"}){
            var bad=state.deepCopy();((ObjectNode)bad.path("mealPlanning")).put(key,"bad");assertThrows(ResponseStatusException.class,()->archives.validate(bad));
        }
        var badFood=state.deepCopy();((ObjectNode)badFood.path("mealPlanning").path("used")).put("alien",1);assertThrows(ResponseStatusException.class,()->archives.validate(badFood));
        var noMain=state.deepCopy();((ObjectNode)noMain.path("mealPlanning").path("used")).put("apple",0);assertThrows(ResponseStatusException.class,()->archives.validate(noMain));
        var badCapacity=state.deepCopy();((ObjectNode)badCapacity.path("mealPlanning")).put("status","cooked").put("capacity",10);assertThrows(ResponseStatusException.class,()->archives.validate(badCapacity));
        assertEquals(1,archives.read(alice).block().revision());
    }
    @Test void earlierMealUsesRoundTripAndRejectDuplicateSlots()throws Exception{
        var state=initial();var uses=state.putArray("plannedMealUses");
        var lunch=uses.addObject().put("slot","2026-12-07T12:00:00.000Z").put("at","2026-12-07T12:15:00.000Z").putNull("currentPlanId");
        lunch.putObject("used").put("milk",15);
        archives.write(alice,request(alice,0,state)).block();
        assertEquals(uses,archives.read(alice).block().state().path("plannedMealUses"));
        assertNull(archives.read(bob).block().state());
        var duplicate=state.deepCopy();duplicate.withArray("plannedMealUses").add(lunch.deepCopy());
        assertThrows(ResponseStatusException.class,()->archives.validate(duplicate));
        lunch.putObject("used").put("milk",0);
        assertThrows(ResponseStatusException.class,()->archives.validate(state));
    }
}
