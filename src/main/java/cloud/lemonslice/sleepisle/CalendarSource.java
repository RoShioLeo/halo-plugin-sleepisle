package cloud.lemonslice.sleepisle;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.MatchResult;
import java.util.regex.Pattern;
import org.springframework.stereotype.Component;
import org.springframework.web.reactive.function.client.WebClient;
import org.springframework.web.util.HtmlUtils;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/** A bounded adapter for public official HTML; upstream timestamps remain authoritative. */
@Component
public class CalendarSource {
    static final String HOST="https://www.pokemonsleep.net";
    static final List<String> LISTS=List.of(HOST+"/zh/news/",HOST+"/zh/news/category/event/",HOST+"/zh/news/category/campaign/");
    static final ObjectMapper JSON=new ObjectMapper();
    private static final Pattern LINK=Pattern.compile("href=[\"']((?:https://www\\.pokemonsleep\\.net)?/zh/news/[0-9]{8,80}/)[\"']");
    private static final Pattern TIME=Pattern.compile("(?is)<time\\b([^>]*)>(.*?)</time>");
    private static final Pattern ATTR=Pattern.compile("([a-zA-Z0-9_-]+)\\s*=\\s*[\"']([^\"']*)[\"']");
    private static final Pattern SECTION_HEADING = Pattern.compile(
        "(?is)<h[1-6]\\b[^>]*>(.*?)</h[1-6]\\s*>|[【〖]([^【〖】〗]{1,1000})[】〗]");
    private static final Set<String> SCHEDULE_LABELS = Set.of("舉辦期間", "活動期間", "企畫期間", "企劃期間", "舉行期間");
    private final WebClient web=WebClient.builder().codecs(c->c.defaultCodecs().maxInMemorySize(1024*1024))
        .defaultHeader("User-Agent","SleepIsle-Lab/0.1 (+https://github.com/RoShioLeo/halo-plugin-sleepisle)").build();
    public record Batch(List<ObjectNode> articles,boolean partial) {}
    static String articleUrl(String value){
        if(value==null)return null;
        String url=value.trim();if(url.startsWith("/"))url=HOST+url;
        return url.matches("https://www\\.pokemonsleep\\.net/zh/news/[0-9]{8,80}/")?url:null;
    }
    static List<String> links(String html){
        var result=new LinkedHashSet<String>();var match=LINK.matcher(html);
        while(match.find())result.add(articleUrl(match.group(1)));
        return new ArrayList<>(result);
    }
    private Mono<String> get(String url){
        // No caller-supplied hosts or redirects. WebClient bounds the decoded response body.
        return web.get().uri(URI.create(url)).retrieve().bodyToMono(String.class).timeout(Duration.ofSeconds(20));
    }
    public Mono<Batch> fetch(CalendarConfig config){
        var partial=new AtomicBoolean();
        var extra=new LinkedHashSet<String>();
        if(config.extraUrls()!=null)for(String line:config.extraUrls().split("\\R")){
            if(line.isBlank())continue;String url=articleUrl(line);if(url==null)throw new IllegalArgumentException("补充公告仅接受官方繁中公告地址");extra.add(url);
        }
        if(extra.size()>10)throw new IllegalArgumentException("最多补充 10 篇官方公告");
        return Flux.fromIterable(LISTS).flatMap(url->get(url).map(CalendarSource::links)
                .onErrorResume(error->{partial.set(true);return Mono.just(List.of());}),3)
            .flatMapIterable(list->list).concatWith(Flux.fromIterable(extra)).distinct().take(30)
            .flatMap(url->get(url).map(html->parse(url,html)).onErrorResume(error->{partial.set(true);return Mono.empty();}),3)
            .collectList().flatMap(articles->articles.isEmpty()?Mono.error(new IllegalStateException("官方公告暂不可用")):Mono.just(new Batch(articles,partial.get())));
    }
    static String text(String html){
        return HtmlUtils.htmlUnescape(html.replaceAll("(?is)<!--.*?-->|<(script|style)\\b[^>]*>.*?</\\1>","")
            .replaceAll("(?i)<br\\s*/?>|</(?:p|div|li|h[1-6])>","\n").replaceAll("(?s)<[^>]+>",""))
            .replace('\u00a0',' ').replaceAll("[\\t ]+"," ").replaceAll(" *\\n *","\n").replaceAll("\\n{3,}","\n\n").trim();
    }
    static String clip(String value,int length){
        int end=Math.min(value.length(),length);if(end>0&&end<value.length()&&Character.isHighSurrogate(value.charAt(end-1)))end--;return value.substring(0,end);
    }
    static String attr(String attributes,String name){
        var match=ATTR.matcher(attributes);while(match.find())if(match.group(1).equals(name))return HtmlUtils.htmlUnescape(match.group(2));return "";
    }
    private static String classContent(String html,String tag,String css){
        var pattern=Pattern.compile("(?is)<"+tag+"\\b[^>]*class=[\"'][^\"']*\\b"+css+"\\b[^\"']*[\"'][^>]*>(.*?)</"+tag+">");
        var match=pattern.matcher(html);return match.find()?match.group(1):"";
    }
    static String hash(String value){
        try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)));}
        catch(Exception failure){throw new IllegalStateException(failure);}
    }
    ObjectNode parse(String url,String html){
        url=articleUrl(url);if(url==null)throw new IllegalArgumentException("非官方公告地址");
        String title=text(classContent(html,"h1","header_4__h1"));
        var bodyStart=Pattern.compile("(?is)<div\\b[^>]*class=[\"'][^\"']*\\barticle_2__content\\b[^\"']*[\"'][^>]*>").matcher(html);
        if(title.isBlank()||!bodyStart.find())throw new IllegalArgumentException("官方公告版式待适配");
        int end=html.indexOf("</article>",bodyStart.end());
        String body=html.substring(bodyStart.end(),end<0?html.length():end);
        var article=JSON.createObjectNode();article.put("id",url.substring(0,url.length()-1).substring(url.substring(0,url.length()-1).lastIndexOf('/')+1));
        article.put("title",title.replaceFirst("^[【\\[].*?[】\\]]\\s*",""));article.put("rawTitle",title);
        var category=Pattern.compile("/zh/news/category/([a-z]+)/").matcher(classContent(html,"header","header_4"));
        article.put("category",category.find()?category.group(1):"unknown");
        article.put("summary","活动详情以官方公告为准。");article.put("extraction","official");
        var source=article.putObject("source");source.put("url",url);source.put("language","zh-Hant");source.put("adapterVersion","official-html-4");source.put("contentHash",hash(title+body));source.put("checkedAt",Instant.now().toString());
        var published=TIME.matcher(classContent(html,"p","header_4__date"));
        if(published.find())try{source.put("publishedAt",Instant.ofEpochSecond(Long.parseLong(attr(published.group(1),"data-time"))).toString());}catch(RuntimeException ignored){}
        String original=text(body);
        article.put("body",clip(original,16000));
        article.put("originalBody",clip(original,64000));
        article.put("originalTruncated",original.length()>64000);
        article.putArray("islands");article.putArray("bonuses");article.putArray("reviewIssues");article.putArray("unconfirmedPeriods");
        var times=article.putArray("times");var positions=new ArrayList<int[]>();var match=TIME.matcher(body);
        while(match.find()&&times.size()<80){
            try{
                long epoch=Long.parseLong(attr(match.group(1),"data-time"));var instant=Instant.ofEpochSecond(epoch);
                int year=instant.atOffset(ZoneOffset.UTC).getYear();if(year<2000||year>2100)continue;
                boolean local=attr(match.group(1),"data-raw-date").equals("1");
                var time=times.addObject();time.put("id","t"+(times.size()-1));time.put("at",local?instant.atOffset(ZoneOffset.UTC).toLocalDateTime().toString():instant.toString());
                time.put("basis",local?"local":"utc");time.put("rawText",text(match.group(2)));positions.add(new int[]{match.start(),match.end()});
            }catch(RuntimeException ignored){/* Unknown metadata stays outside confirmed periods. */}
        }
        addOfficialPeriods(article, body, positions);
        if(article.path("periods").isEmpty())article.withArray("reviewIssues").add("活动期间尚未确认");
        CalendarTeamRules.compile(article,null);
        return article;
    }
    private static void addOfficialPeriods(ObjectNode article, String body, List<int[]> positions) {
        var headings = SECTION_HEADING.matcher(body).results().toList();
        boolean hasSchedule = headings.stream().map(CalendarSource::sectionLabel).anyMatch(CalendarSource::isScheduleLabel);
        var periods = article.putArray("periods");
        var times = article.path("times");
        var seen = new LinkedHashSet<String>();
        int nextHeading = 0;
        String label = "活动";
        for (int i = 0; i + 1 < positions.size(); i++) {
            var first = positions.get(i);
            var last = positions.get(i + 1);
            while (nextHeading < headings.size() && headings.get(nextHeading).end() <= first[0]) {
                label = sectionLabel(headings.get(nextHeading++));
            }
            // Dates inside headings describe rewards or individual days rather than the section's schedule.
            if (nextHeading < headings.size() && headings.get(nextHeading).start() < last[1]) continue;
            if (hasSchedule && !isScheduleLabel(label)) continue;
            if (!text(body.substring(first[1], last[0])).matches("[～~至到—–－-]")) continue;

            var start = times.get(i);
            var finish = times.get(i + 1);
            if (!validRange(start, finish)) continue;
            String key = start.path("at").asText() + "/" + finish.path("at").asText() + "/" + start.path("basis").asText();
            if (seen.add(key)) addPeriod(periods.addObject(), "p" + periods.size(), clip(label, 50), start, finish);
        }
    }

    private static String sectionLabel(MatchResult heading) {
        String label = text(heading.group(1) == null ? heading.group(2) : heading.group(1));
        return label.replaceFirst("^[【〖](.*)[】〗]$", "$1").strip();
    }

    static boolean isScheduleLabel(String label) {
        return SCHEDULE_LABELS.contains(label);
    }

    static boolean validRange(JsonNode start,JsonNode end){
        if(start==null||end==null||!start.path("basis").asText().equals(end.path("basis").asText()))return false;
        try{
            long seconds;
            if(start.path("basis").asText().equals("local"))seconds=Duration.between(LocalDateTime.parse(start.path("at").asText()),LocalDateTime.parse(end.path("at").asText())).getSeconds();
            else seconds=Duration.between(Instant.parse(start.path("at").asText()),Instant.parse(end.path("at").asText())).getSeconds();
            return seconds>0&&seconds<=400L*86400;
        }catch(RuntimeException failure){return false;}
    }
    static void addPeriod(ObjectNode output,String id,String label,JsonNode start,JsonNode end){
        output.put("id",id);output.put("label",label);output.put("startsAt",start.path("at").asText());output.put("endsAt",end.path("at").asText());output.put("timeBasis",start.path("basis").asText());
    }
    ObjectNode enrich(ObjectNode article,JsonNode result){
        if(!result.path("summary").isTextual()||!result.path("phases").isArray()||!result.path("bonuses").isArray()||!result.path("reviewIssues").isArray())throw new IllegalArgumentException("AI 日历结构不完整");
        var out=article.deepCopy();out.put("extraction","ai");
        out.putArray("islands");out.putArray("bonuses");out.putArray("reviewIssues");out.putArray("unconfirmedPeriods");var basePeriods=out.putArray("periods");
        for(var period:article.path("periods"))if(!period.path("id").asText().startsWith("ai"))basePeriods.add(period);
        if(basePeriods.isEmpty())out.withArray("reviewIssues").add("活动期间尚未确认");
        String summary=result.path("summary").asText("");if(!summary.isBlank())out.put("summary",summary.substring(0,Math.min(300,summary.length())));
        String category=result.path("category").asText("");if(category.matches("[a-z_-]{1,40}"))out.put("category",category);
        if(result.path("islands").isArray())for(var item:result.path("islands"))if(item.isTextual()&&item.asText().length()<=60&&out.withArray("islands").size()<12)out.withArray("islands").add(item.asText());
        if(result.path("bonuses").isArray())for(var bonus:result.path("bonuses")){
            if(out.withArray("bonuses").size()>=16)break;
            var clean=out.withArray("bonuses").addObject();String type=bonus.path("type").asText("unknown");clean.put("type",type.matches("[a-zA-Z0-9_.-]{1,80}")?type:"unknown");
            clean.put("support","display_only");String raw=bonus.path("rawText").asText("");clean.put("rawText",raw.substring(0,Math.min(200,raw.length())));
            if(bonus.path("params").isObject()&&bonus.path("params").toString().length()<=1500)clean.set("params",bonus.path("params"));else clean.putObject("params");
        }
        if(result.path("phases").isArray())for(var phase:result.path("phases")){
            if(out.withArray("periods").size()>=16)break;
            JsonNode start=null,end=null;
            for(var time:article.path("times")){if(time.path("id").asText().equals(phase.path("startRef").asText()))start=time;if(time.path("id").asText().equals(phase.path("endRef").asText()))end=time;}
            if(!validRange(start,end)){out.withArray("reviewIssues").add("AI 时段未能匹配官方时间数据");continue;}
            boolean duplicate=false;for(var period:out.path("periods"))if(period.path("startsAt").equals(start.path("at"))&&period.path("endsAt").equals(end.path("at")))duplicate=true;
            if(!duplicate){String label=phase.path("name").asText("活动");addPeriod(out.withArray("unconfirmedPeriods").addObject(),"ai"+out.withArray("unconfirmedPeriods").size(),label.substring(0,Math.min(40,label.length())),start,end);out.withArray("reviewIssues").add("AI 补充时段待核对，未加入日历");}
        }
        if(result.path("reviewIssues").isArray())for(var issue:result.path("reviewIssues"))if(issue.isTextual()&&issue.asText().length()<=160&&out.withArray("reviewIssues").size()<12)out.withArray("reviewIssues").add(issue.asText());
        CalendarTeamRules.compile(out,result.get("teamActions"));
        return out;
    }
    static boolean isCalendarActivity(JsonNode article){
        // Some full campaign announcements (e.g. Valentine's Day) are filed under Information.
        String title=article.path("rawTitle").asText();
        boolean declared=title.matches("^[【〖](?:活動|企畫|企劃)[】〗].+");
        if(declared && "information".equals(article.path("category").asText()) && !article.path("teamRules").isEmpty()
            && !Pattern.compile("限定包|禮包|組合包|禮盒").matcher(title).find())return true;
        if(java.util.Set.of("information","maintenance","update","notice","product","goods").contains(article.path("category").asText("").toLowerCase(java.util.Locale.ROOT)))return false;
        return !Pattern.compile("限定包|礼包|禮包|组合包|組合包|礼盒|禮盒").matcher(article.path("title").asText("")+" "+article.path("rawTitle").asText("")).find();
    }
    static ObjectNode publicArticle(ObjectNode article){
        var copy=JSON.createObjectNode();for(String key:List.of("id","title","rawTitle","category","summary","source","periods","islands","bonuses","reviewIssues","unconfirmedPeriods","extraction"))if(article.has(key))copy.set(key,article.get(key));
        if (article.path("teamRules").isArray() && !article.path("teamRules").isEmpty()) {
            var published=copy.putArray("teamRules");
            for (var rule:article.path("teamRules")) {
                var visible=(ObjectNode)rule.deepCopy();
                if (article.has("displayTitle") && !"skill-week".equals(rule.path("id").asText()))
                    visible.put("label",CalendarTeamRules.label(article));
                published.add(visible);
            }
            if ("information".equals(copy.path("category").asText())) copy.put("category","campaign");
        }
        return copy;
    }
    ObjectNode publicBody(ObjectNode article){
        boolean converted=GlyphLensClient.ready(article);
        var copy=JSON.createObjectNode();copy.put("id",article.path("id").asText());copy.put("title",converted?article.path("displayTitle").asText():article.path("rawTitle").asText(article.path("title").asText()));
        String body=converted?article.path("displayBody").asText():article.path("originalBody").asText(article.path("body").asText());
        copy.put("body",clip(body,64000));copy.put("truncated",article.path("originalTruncated").asBoolean()||body.length()>64000);copy.put("language",converted?"zh-Hans":"zh-Hant");
        copy.set("source",article.path("source"));return copy;
    }
}
