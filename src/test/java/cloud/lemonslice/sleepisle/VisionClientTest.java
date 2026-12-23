package cloud.lemonslice.sleepisle;

import static org.junit.jupiter.api.Assertions.*;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Base64;
import java.util.concurrent.atomic.AtomicReference;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

class VisionClientTest {
    final ObjectMapper mapper=new ObjectMapper();
    final VisionClient client=new VisionClient();
    VisionConfig config(String url,int limit){return new VisionConfig(true,url,"vision-model","server-only-secret",true,false,limit);}
    JsonNode input()throws Exception{
        var stream=new ByteArrayOutputStream();ImageIO.write(new BufferedImage(2,2,BufferedImage.TYPE_INT_RGB),"png",stream);
        return mapper.readTree("{\"kind\":\"inventory\",\"images\":[\"data:image/png;base64,"+Base64.getEncoder().encodeToString(stream.toByteArray())+"\"]}");
    }
    String completion(String content)throws com.fasterxml.jackson.core.JsonProcessingException{
        var node=mapper.createObjectNode();node.putArray("choices").addObject().put("finish_reason","stop").putObject("message").put("content",content);return node.toString();
    }
    @Test void endpointsRejectEmbeddedCredentialsAndNonlocalPlaintext(){
        assertEquals("https://vision.example/v1/chat/completions",VisionClient.endpoint("https://vision.example/v1/").toString());
        assertEquals("http://127.0.0.1:8123/v1/chat/completions",VisionClient.endpoint("http://127.0.0.1:8123/v1").toString());
        for(String url:new String[]{"http://vision.example/v1","https://secret@vision.example/v1","https://vision.example/v1?key=secret","file:///tmp/file"})assertThrows(ResponseStatusException.class,()->VisionClient.endpoint(url));
    }
    @Test void payloadIncludesImagesWithHighDetailAndKeepsApiKeyOutOfContent()throws Exception{
        var payload=client.payload(config("https://vision.example/v1",10),input());
        assertEquals("json_object",payload.path("response_format").path("type").asText());
        assertEquals("high",payload.path("messages").path(1).path("content").path(1).path("image_url").path("detail").asText());
        assertFalse(payload.toString().contains("server-only-secret"));
        var bad=input().deepCopy();((com.fasterxml.jackson.databind.node.ObjectNode)bad).putArray("images").add("https://remote.example/image.png");
        assertThrows(ResponseStatusException.class,()->client.payload(config("https://vision.example/v1",10),bad));
        assertThrows(ResponseStatusException.class,()->VisionClient.validateImage(new byte[]{1,2,3,4},"data:image/png;base64"));
        var tooMany=(com.fasterxml.jackson.databind.node.ObjectNode)input();var images=tooMany.putArray("images");for(int i=0;i<7;i++)images.add("bad");
        assertThrows(ResponseStatusException.class,()->client.payload(config("https://vision.example/v1",10),tooMany));
    }
    @Test void parserRejectsTruncationInvalidJsonAndUpstreamSecrets()throws Exception{
        var parsed=client.parseResponse(200,completion("```json\n{\"kind\":\"inventory\",\"items\":[{\"name\":\"milk\",\"quantity\":30}]}\n```"),"inventory");assertEquals(30,parsed.path("items").path(0).path("quantity").asInt());
        var bad=assertThrows(ResponseStatusException.class,()->client.parseResponse(500,"secret-provider-error-and-key","inventory"));assertFalse(bad.getReason().contains("secret"));
        assertThrows(ResponseStatusException.class,()->client.parseResponse(200,completion("not json"),"inventory"));
        assertThrows(ResponseStatusException.class,()->client.parseResponse(200,completion("{}"),"inventory"));
        assertThrows(ResponseStatusException.class,()->client.parseResponse(200,completion("{\"items\":[]}").replace("stop","length"),"inventory"));
    }
    @Test void recipeRequestsUseTheRecipeSchemaAndRejectUnrelatedOrUnboundedResponses()throws Exception{
        var request=(com.fasterxml.jackson.databind.node.ObjectNode)input();request.put("kind","recipes");
        var payload=client.payload(config("https://vision.example/v1",10),request);
        assertTrue(payload.path("messages").path(1).path("content").path(0).path("text").asText().contains("kind=recipes"));
        assertTrue(payload.path("messages").path(0).path("content").asText().contains("右上角火焰旁为能量"));
        assertEquals(23,client.parseResponse(200,completion("{\"recipes\":[{\"name\":\"哞哞熱鮮奶\",\"level\":23}]}"),"recipes").path("recipes").get(0).path("level").asInt());
        assertThrows(ResponseStatusException.class,()->client.parseResponse(200,completion("{\"items\":[]}"),"recipes"));
        var huge=mapper.createObjectNode();var rows=huge.putArray("recipes");for(int i=0;i<101;i++)rows.addObject().put("name","milk").put("level",1);
        assertThrows(ResponseStatusException.class,()->client.parseResponse(200,completion(huge.toString()),"recipes"));
    }
    @Test void batchRequestsIdentifyGroupedSourceImagesAndRejectDuplicateAssignments()throws Exception{
        var request=(com.fasterxml.jackson.databind.node.ObjectNode)input();
        request.put("kind","pokemon-batch");
        var images=(com.fasterxml.jackson.databind.node.ArrayNode)request.path("images");
        images.add(images.get(0));
        var messages=client.payload(config("https://vision.example/v1",10),request).path("messages");
        var prompt=messages.path(0).path("content").asText();
        assertTrue(prompt.contains("洗翠卡蒂狗")&&prompt.contains("berryName")&&prompt.contains("mainSkillName"));
        var content=messages.path(1).path("content");
        assertTrue(content.path(1).path("text").asText().contains("第 1 张"));
        assertTrue(content.path(3).path("text").asText().contains("第 2 张"));
        String grouped="""
            {"kind":"pokemon-batch","entries":[{"imageIndices":[1,2],"pokemon":{"speciesName":"水箭龟"}}]}
            """;
        assertEquals(2,client.parseResponse(200,completion(grouped),"pokemon-batch",2).path("entries").path(0).path("imageIndices").size());
        for(String indices:new String[]{"[1,1]","[1,3]","[]","[1.5]"}){
            var invalid=grouped.replace("[1,2]",indices);
            assertThrows(ResponseStatusException.class,()->client.parseResponse(200,completion(invalid),"pokemon-batch",2));
        }
    }
    @Test void autoRecognitionValidatesDetectedSchemasAndPreservesAnUnknownType()throws Exception{
        assertEquals("unknown",client.parseResponse(200,completion("{\"kind\":\"unknown\"}"),"auto").path("kind").asText());
        assertEquals("recipes",client.parseResponse(200,completion("{\"kind\":\"recipes\",\"recipes\":[]}"),"auto").path("kind").asText());
        assertThrows(ResponseStatusException.class,()->client.parseResponse(200,completion("{\"kind\":\"recipes\",\"items\":[]}"),"auto"));
        assertThrows(ResponseStatusException.class,()->client.parseResponse(200,completion("{\"kind\":\"other\"}"),"auto"));
    }
    @Test void realHttpAdapterUsesServerCredentialsAndEnforcesPerUserQuota()throws Exception{
        var observed=new AtomicReference<String>();var auth=new AtomicReference<String>();
        var server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
        server.createContext("/v1/chat/completions",exchange->{
            observed.set(new String(exchange.getRequestBody().readAllBytes(),StandardCharsets.UTF_8));auth.set(exchange.getRequestHeaders().getFirst("Authorization"));
            var kind=mapper.readTree(observed.get()).path("messages").path(1).path("content").path(0).path("text").asText();
            byte[] bytes=completion(kind.contains("kind=recipes")?"{\"kind\":\"recipes\",\"recipes\":[{\"name\":\"哞哞熱鮮奶\",\"level\":23}]}":"{\"kind\":\"inventory\",\"items\":[{\"name\":\"milk\",\"quantity\":30}]}").getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type","application/json");exchange.sendResponseHeaders(200,bytes.length);exchange.getResponseBody().write(bytes);exchange.close();
        });server.start();
        try{
            var c=config("http://127.0.0.1:"+server.getAddress().getPort()+"/v1",1);
            assertEquals(30,client.recognize(c,"alice",input()).block(Duration.ofSeconds(5)).path("items").path(0).path("quantity").asInt());
            assertEquals("Bearer server-only-secret",auth.get());assertTrue(observed.get().contains("data:image/png;base64"));assertFalse(observed.get().contains("server-only-secret"));
            var quota=assertThrows(ResponseStatusException.class,()->client.recognize(c,"alice",input()).block(Duration.ofSeconds(5)));assertEquals(429,quota.getStatusCode().value());
            assertNotNull(client.recognize(c,"bob",input()).block(Duration.ofSeconds(5)));
            var recipeInput=(com.fasterxml.jackson.databind.node.ObjectNode)input();recipeInput.put("kind","recipes");
            assertEquals(23,client.recognize(c,"charlie",recipeInput).block(Duration.ofSeconds(5)).path("recipes").get(0).path("level").asInt());
            assertEquals("Bearer server-only-secret",auth.get());assertFalse(observed.get().contains("server-only-secret"));
        }finally{server.stop(0);}
    }
    @Test void accessSeparatesManualDataFromPaidVisionFeature(){
        var disabled=VisionConfig.empty();var c=config("https://vision.example/v1",10);
        assertEquals(401,assertThrows(ResponseStatusException.class,()->Access.require(new Access.Identity("",false,false),c)).getStatusCode().value());
        assertEquals(403,assertThrows(ResponseStatusException.class,()->Access.require(new Access.Identity("member",true,false),c)).getStatusCode().value());
        assertEquals(503,assertThrows(ResponseStatusException.class,()->Access.require(new Access.Identity("admin",true,true),disabled)).getStatusCode().value());
        assertDoesNotThrow(()->Access.require(new Access.Identity("admin",true,true),c));
        assertDoesNotThrow(()->Access.require(new Access.Identity("member",true,false),new VisionConfig(true,c.baseUrl(),c.model(),c.apiKey(),true,true,10)));
    }
}
