package cloud.lemonslice.sleepisle;

import static org.junit.jupiter.api.Assertions.*;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.junit.jupiter.api.Test;

class CalendarSourceTest {
    static final String URL="https://www.pokemonsleep.net/zh/news/343537373035343036333435353130393133/";
    static String html(String body){return "<header class='header_4'><a href='/zh/news/category/event/'>活動</a><p class='header_4__date'><time data-time='1794538800'>2026/11/13</time></p><h1 class='header_4__h1'>【活動】第41次「好眠日」</h1></header><div class='article_2__content wp_content_4'>"+body+"</div></article>";}
    static String time(long epoch,boolean local){return "<time data-time='"+epoch+"' data-raw-date='"+(local?1:0)+"'>官方时间</time>";}
    static String body(){return "<p>【舉辦期間】<br>"+time(1795406400L,true)+"～"+time(1795665599L,true)+"</p>";}
    ObjectNode article(){return new CalendarSource().parse(URL,html(body()));}
    ObjectNode result(){var value=CalendarSource.JSON.createObjectNode();value.put("summary","活動獎勵");value.putArray("phases");value.putArray("bonuses");value.putArray("islands");value.putArray("reviewIssues");return value;}
    @Test void localOfficialTimestampsPreserveWallTimeAndDuplicateMissionRangesAreCollapsed(){
        var parsed=new CalendarSource().parse(URL,html(body()+"<p>【任務期間】"+time(1795406400L,true)+"～"+time(1795665599L,true)+"</p>"));
        assertEquals("第41次「好眠日」",parsed.path("title").asText());assertEquals("event",parsed.path("category").asText());assertEquals(1,parsed.path("periods").size());
        var period=parsed.path("periods").get(0);assertEquals("2026-11-23T04:00",period.path("startsAt").asText());assertEquals("2026-11-26T03:59:59",period.path("endsAt").asText());assertEquals("local",period.path("timeBasis").asText());
    }
    @Test void fixedOfficialTimestampsRemainUtcAndTheSourceHostIsRestricted(){
        var parsed=new CalendarSource().parse(URL,html(time(1795406400L,false)+"～"+time(1795665599L,false)));
        assertEquals("2026-11-23T04:00:00Z",parsed.path("periods").get(0).path("startsAt").asText());assertEquals("utc",parsed.path("periods").get(0).path("timeBasis").asText());
        assertNull(CalendarSource.articleUrl("https://evil.example/zh/news/12345678/"));assertNull(CalendarSource.articleUrl("https://www.pokemonsleep.net@evil.example/zh/news/12345678/"));assertNull(CalendarSource.articleUrl(URL+"?redirect=elsewhere"));
    }
    @Test void unknownBonusesRemainDisplayOnlyAndRawFieldsArePreserved(){
        var result=result();var bonus=result.withArray("bonuses").addObject();bonus.put("type","new.activity.rule");bonus.put("rawText","未知獎勵 +3");bonus.put("support","calculable");bonus.putObject("params").put("amount",3).put("condition","特殊条件");
        var enriched=new CalendarSource().enrich(article(),result);
        assertEquals("活动奖励",enriched.path("summary").asText());assertEquals("new.activity.rule",enriched.path("bonuses").get(0).path("type").asText());assertEquals("display_only",enriched.path("bonuses").get(0).path("support").asText());assertEquals(3,enriched.path("bonuses").get(0).path("params").path("amount").asInt());
    }
    @Test void invalidAiDatesCannotReplaceConfirmedPeriodsAndUnpairedDatesRequireReview(){
        var source=new CalendarSource();var result=result();result.withArray("phases").addObject().put("name","活动").put("startRef","made-up-date").put("endRef","t1");
        var enriched=source.enrich(article(),result);assertEquals(1,enriched.path("periods").size());assertFalse(enriched.path("reviewIssues").isEmpty());
        var unpaired=source.parse(URL,html(time(1795406400L,true)+"与"+time(1795665599L,true)));
        result=result();result.withArray("phases").addObject().put("name","AI推测阶段").put("startRef","t0").put("endRef","t1");
        enriched=source.enrich(unpaired,result);assertEquals(0,enriched.path("periods").size());assertEquals(1,enriched.path("unconfirmedPeriods").size());
    }
    @Test void noticesWithoutDatesStayReviewableAndMalformedAiDoesNotEraseThem(){
        var parsed=new CalendarSource().parse(URL,html("新企畫詳情待公布"));assertTrue(parsed.path("periods").isEmpty());assertFalse(parsed.path("reviewIssues").isEmpty());
        assertThrows(IllegalArgumentException.class,()->new CalendarSource().enrich(parsed,CalendarSource.JSON.createObjectNode()));
    }
    @Test void publicViewsExcludePrivateArticleBodiesAndSourceCollectionDeduplicatesLinks(){
        var parsed=article();parsed.put("aiSignature","private-provider-fingerprint");var visible=CalendarSource.publicArticle(parsed);
        assertFalse(visible.has("body"));assertFalse(visible.has("originalBody"));assertFalse(visible.has("times"));assertFalse(visible.has("aiSignature"));assertTrue(visible.has("source"));
        assertEquals(1,CalendarSource.links("<a href='"+URL+"'>x</a><a href='/zh/news/343537373035343036333435353130393133/'>x</a>").size());
    }
    @Test void originalNoticePreservesParagraphsAndCannotExposeScriptsOrInternalAiFields(){
        var source=new CalendarSource();var article=source.parse(URL,html("<p>第一段活動原文。</p><p>第二段<br>下一行。</p><script>alert('unsafe')</script>"));article.put("aiSignature","private");
        var detail=CalendarSource.publicBody(article);
        assertEquals("第一段活動原文。\n第二段\n下一行。",detail.path("body").asText());assertFalse(detail.has("aiSignature"));assertFalse(detail.has("times"));assertFalse(detail.path("truncated").asBoolean());
        var longArticle=source.parse(URL,html("甲".repeat(20000)));assertEquals(20000,CalendarSource.publicBody(longArticle).path("body").asText().length());assertEquals(16000,longArticle.path("body").asText().length());
    }
}
