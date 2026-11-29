package cloud.lemonslice.sleepisle;

import static org.junit.jupiter.api.Assertions.*;
import com.fasterxml.jackson.databind.JsonNode;
import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

class AiConnectionTestTest {
    @Test void draftsOverrideOnlyTheRequestedModelAndDoNotRequireRecognitionToBeEnabled(){
        var saved=new VisionConfig(false,"https://saved.example/v1","gpt-6.1-terra","saved-key",true,false,10);
        var draft=CalendarSource.JSON.valueToTree(Map.of("kind","vision","settings",Map.of("baseUrl","https://draft.example/v1","model","gpt-6.1-terra","apiKey","draft-key")));
        var probe=AiConnectionTest.resolve(draft,saved,CalendarConfig.defaults());assertEquals("https://draft.example/v1",probe.config().baseUrl());assertEquals("draft-key",probe.config().apiKey());assertTrue(probe.config().enabled());assertFalse(saved.enabled());assertEquals("saved-key",saved.apiKey());
        var calendar=AiConnectionTest.resolve(CalendarSource.JSON.valueToTree(Map.of("kind","calendar","settings",Map.of("model","gpt-6-luna"))),saved,CalendarConfig.defaults());
        assertEquals(saved.baseUrl(),calendar.config().baseUrl());assertEquals(saved.apiKey(),calendar.config().apiKey());assertEquals("gpt-6-luna",calendar.config().model());
        assertEquals(saved.model(),AiConnectionTest.resolve(CalendarSource.JSON.valueToTree(Map.of("kind","calendar","settings",Map.of("model",""))),saved,CalendarConfig.defaults()).config().model());
        for(var body:java.util.List.of(Map.of("kind","bad"),Map.of("kind","calendar","settings",Map.of("baseUrl","https://other.example")),Map.of("kind","vision","settings",Map.of("apiKey",123))))assertThrows(ResponseStatusException.class,()->AiConnectionTest.resolve(CalendarSource.JSON.valueToTree(body),saved,CalendarConfig.defaults()));
    }
    @Test void modernOpenAiAndLegacyProvidersUseCompatibleOutputOptions()throws Exception{
        var images=new VisionClientTest().input();var client=new VisionClient();
        var modern=client.payload(new VisionConfig(true,"https://api.openai.com/v1","gpt-6.1-terra","key",true,false,10),images);
        assertEquals(8192,modern.path("max_completion_tokens").asInt());assertEquals("low",modern.path("reasoning_effort").asText());assertFalse(modern.has("max_tokens"));
        var legacy=client.payload(new VisionConfig(true,"https://compatible.example/v1","vision-model","key",true,false,10),images);
        assertEquals(4096,legacy.path("max_tokens").asInt());assertFalse(legacy.has("reasoning_effort"));
        var text=AiConnectionTest.payload(new AiConnectionTest.Probe("calendar",new VisionConfig(true,"https://api.openai.com/v1","gpt-6-luna","key",true,false,10)));
        assertEquals(4096,text.path("max_completion_tokens").asInt());assertEquals("none",text.path("reasoning_effort").asText());assertFalse(text.toString().contains("image_url"));
    }
    @Test void probesUseActualHttpImageOrTextAndNeverReturnTheProviderKey()throws Exception{
        var sent=new AtomicReference<JsonNode>();var auth=new AtomicReference<String>();
        var server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
        server.createContext("/v1/chat/completions",exchange->{
            var body=CalendarSource.JSON.readTree(exchange.getRequestBody());sent.set(body);auth.set(exchange.getRequestHeaders().getFirst("Authorization"));
            String content=body.path("model").asText().contains("terra")?"{\"color\":\"red\",\"number\":7}":"{\"count\":3}";
            var reply=CalendarSource.JSON.createObjectNode();reply.putArray("choices").addObject().put("finish_reason","stop").putObject("message").put("content",content);
            byte[] bytes=reply.toString().getBytes(StandardCharsets.UTF_8);exchange.getResponseHeaders().set("Content-Type","application/json");exchange.sendResponseHeaders(200,bytes.length);exchange.getResponseBody().write(bytes);exchange.close();
        });server.start();
        try{
            var tester=new AiConnectionTest();var base="http://127.0.0.1:"+server.getAddress().getPort()+"/v1";
            for(String kind:java.util.List.of("vision","calendar")){
                var config=new VisionConfig(true,base,kind.equals("vision")?"gpt-6.1-terra":"gpt-6-luna","private-test-key",true,false,10);
                var result=tester.run("owner",new AiConnectionTest.Probe(kind,config)).block(Duration.ofSeconds(5));
                assertEquals(true,result.get("success"));assertEquals(kind,result.get("kind"));assertEquals("Bearer private-test-key",auth.get());assertFalse(result.toString().contains("private-test-key"));assertFalse(sent.get().toString().contains("private-test-key"));
                assertEquals(kind.equals("vision"),sent.get().toString().contains("data:image/png;base64,"));assertFalse(sent.get().has("profiles"));assertFalse(sent.get().has("originalBody"));
            }
            for(int i=0;i<8;i++)tester.run("owner",new AiConnectionTest.Probe("calendar",new VisionConfig(true,base,"gpt-6-luna","",true,false,10))).block(Duration.ofSeconds(5));
            assertEquals(429,assertThrows(ResponseStatusException.class,()->tester.run("owner",new AiConnectionTest.Probe("calendar",new VisionConfig(true,base,"gpt-6-luna","",true,false,10))).block()).getStatusCode().value());
        }finally{server.stop(0);}
    }
    @Test void failuresAreSpecificButCannotEchoAnUpstreamCredential()throws Exception{
        var tester=new AiConnectionTest();
        for(int status:new int[]{400,401,403,404,429,500}){
            var error=assertThrows(ResponseStatusException.class,()->tester.parse(status,"private-provider-key","calendar"));assertTrue(error.getReason().contains("HTTP "+status));assertFalse(error.getReason().contains("private-provider-key"));
        }
        String wrong=new VisionClientTest().completion("{\"color\":\"blue\",\"number\":8}");assertThrows(ResponseStatusException.class,()->tester.parse(200,wrong,"vision"));
        assertThrows(ResponseStatusException.class,()->tester.parse(200,"not-json","calendar"));
    }
}
