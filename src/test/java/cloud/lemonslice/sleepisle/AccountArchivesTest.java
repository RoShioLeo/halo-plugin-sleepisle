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
}
