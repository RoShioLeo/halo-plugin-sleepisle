package cloud.lemonslice.sleepisle;

import static org.junit.jupiter.api.Assertions.*;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.junit.jupiter.api.Test;

class CalendarSourceTest {
    @Test void boundedOriginalAndAiTextNeverCutThroughASupplementaryCharacter(){
        String value="甲".repeat(63999)+"𠀀";var article=new CalendarSource().parse(URL,html(value));
        assertEquals(63999,article.path("originalBody").asText().length());assertTrue(article.path("originalTruncated").asBoolean());
        assertEquals("甲",CalendarSource.clip("甲𠀀",2));assertEquals("甲𠀀",CalendarSource.clip("甲𠀀",3));
    }
    static final String URL="https://www.pokemonsleep.net/zh/news/343537373035343036333435353130393133/";
    static String html(String body){return "<header class='header_4'><a href='/zh/news/category/event/'>活動</a><p class='header_4__date'><time data-time='1794538800'>2026/11/13</time></p><h1 class='header_4__h1'>【活動】第41次「好眠日」</h1></header><div class='article_2__content wp_content_4'>"+body+"</div></article>";}
    static String time(long epoch,boolean local){return "<time data-time='"+epoch+"' data-raw-date='"+(local?1:0)+"'>官方时间</time>";}
    static String body(){return "<p>【舉辦期間】<br>"+time(1795406400L,true)+"～"+time(1795665599L,true)+"</p>";}
    ObjectNode article(){return new CalendarSource().parse(URL,html(body()));}
    ObjectNode result(){var value=CalendarSource.JSON.createObjectNode();value.put("summary","活动奖励");value.putArray("phases");value.putArray("bonuses");value.putArray("islands");value.putArray("reviewIssues");return value;}
    @Test void bundleAndInformationNoticesAreNotCalendarActivities(){
        var value=article();assertTrue(CalendarSource.isCalendarActivity(value));
        value.put("category","campaign");assertTrue(CalendarSource.isCalendarActivity(value));
        value.put("title","新月日限定包vol.20");assertFalse(CalendarSource.isCalendarActivity(value));
        value.put("title","新的活动").put("category","information");assertFalse(CalendarSource.isCalendarActivity(value));
        value.put("category","future_event_kind");assertTrue(CalendarSource.isCalendarActivity(value));
    }
    @Test void localOfficialTimestampsPreserveWallTimeAndDuplicateMissionRangesAreCollapsed(){
        var parsed=new CalendarSource().parse(URL,html(body()+"<p>【任務期間】"+time(1795406400L,true)+"～"+time(1795665599L,true)+"</p>"));
        assertEquals("第41次「好眠日」",parsed.path("title").asText());assertEquals("event",parsed.path("category").asText());assertEquals(1,parsed.path("periods").size());
        var period=parsed.path("periods").get(0);assertEquals("2026-11-23T04:00",period.path("startsAt").asText());assertEquals("2026-11-26T03:59:59",period.path("endsAt").asText());assertEquals("local",period.path("timeBasis").asText());
    }
    @Test void holidayScheduleExcludesRewardDaysAndGiftDistribution(){
        String event = time(1797825600L, true) + "～" + time(1798430340L, true);
        String rewards = time(1797811200L, true) + "～" + time(1797984000L, true);
        String gifts = time(1798200000L, true) + "～" + time(1799758800L, true);
        var parsed = new CalendarSource().parse(URL, html("""
            <p>【舉辦期間】<br />・%s</p>
            <p>【任務期間】<br />・%s</p>
            <h1>獎勵</h1>
            <p>【其他日子（%s）】<br />・睡眠研究獎勵</p>
            <h1>佳節禮物</h1>
            <p>【發放期間】<br />・%s</p>
            """.formatted(event, event, rewards, gifts)));

        assertEquals(1, parsed.path("periods").size());
        var period = parsed.path("periods").get(0);
        assertEquals("舉辦期間", period.path("label").asText());
        assertEquals("2026-12-21T04:00", period.path("startsAt").asText());
        assertEquals("2026-12-28T03:59", period.path("endsAt").asText());
        assertEquals("local", period.path("timeBasis").asText());
        assertEquals(8, parsed.path("times").size());
        assertTrue(parsed.path("originalBody").asText().contains("【發放期間】"));
    }
    @Test void bothOfficialWeeksAreKeptWhenAMissionOrRewardOverlapsThem(){
        String firstWeek = time(1797825600L, true) + "～" + time(1798430340L, true);
        String secondWeek = time(1798430400L, true) + "～" + time(1799035140L, true);
        String rewards = time(1798200000L, true) + "～" + time(1799758800L, true);
        var parsed = new CalendarSource().parse(URL, html("""
            <p>〖任務期間〗<br />・%s</p>
            <h2>〖舉辦期間〗</h2>
            <p>・第1週：%s<br />・第2週：%s</p>
            <h1>獎勵</h1>
            <p>%s</p>
            """.formatted(firstWeek, firstWeek, secondWeek, rewards)));

        var periods = parsed.path("periods");
        assertEquals(2, periods.size());
        assertEquals("舉辦期間", periods.get(0).path("label").asText());
        assertEquals("2026-12-28T03:59", periods.get(0).path("endsAt").asText());
        assertEquals("舉辦期間", periods.get(1).path("label").asText());
        assertEquals("2027-01-04T03:59", periods.get(1).path("endsAt").asText());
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
    @Test void skillWeekUsesOfficialRewardsAndEventWindowFromTheCachedArticle(){
        var source=new CalendarSource();
        String rewards="<p>〖活動營地〗<br>・所有營地</p><p>〖所有日子〗<br>"
            +"・專長為「技能」的幫手寶可夢的主技能發動機率會是1.5倍。<br>"
            +"・專長為「技能」的幫手寶可夢發動主技能時，主技能等級+3。</p>";
        String missions="<p>〖任務期間〗<br>"+time(1795406500L,true)+"～"+time(1795665599L,true)+"</p>";
        String notice=html(body()+missions+rewards).replace("【活動】第41次「好眠日」","〖企畫〗「強化發動！技能週vol.4」");
        var article=source.parse(URL,notice);
        var ai=result();
        ai.withArray("bonuses").addObject().put("type","skillTriggerMultiplier").putObject("params").put("value",99);
        var stored=source.enrich(article,ai);
        var visible=CalendarSource.publicArticle(CalendarSource.publicArticle(stored));
        var rule=visible.path("teamRules").get(0);
        assertEquals("skill-week",rule.path("id").asText());
        assertEquals("Skills",rule.path("specialties").get(0).asText());
        assertEquals("All",rule.path("specialties").get(1).asText());
        assertEquals(1,rule.path("periods").size());
        assertEquals("2026-11-23T04:00",rule.path("periods").get(0).path("startsAt").asText());
        assertEquals(1.5,rule.path("modifiers").get(0).path("value").asDouble());
        assertEquals(3,rule.path("modifiers").get(1).path("value").asInt());
        assertFalse(visible.has("originalBody"));
        assertFalse(CalendarSource.publicArticle(source.parse(URL,notice.replace("所有日子","前半週"))).has("teamRules"));
        assertFalse(CalendarSource.publicArticle(source.parse(URL,notice.replace("所有營地","萌綠之島"))).has("teamRules"));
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
        var detail=source.publicBody(article);
        assertEquals("第一段活動原文。\n第二段\n下一行。",detail.path("body").asText());assertEquals("zh-Hant",detail.path("language").asText());assertTrue(article.path("originalBody").asText().contains("活動"));assertEquals(article.path("source"),detail.path("source"));assertFalse(detail.has("aiSignature"));assertFalse(detail.has("times"));assertFalse(detail.path("truncated").asBoolean());
        var longArticle=source.parse(URL,html("甲".repeat(20000)));assertEquals(20000,source.publicBody(longArticle).path("body").asText().length());assertEquals(16000,longArticle.path("body").asText().length());
        var numbers=source.parse(URL,html("<p>寶可夢活動獎勵：2026/12/7 04:00，幫忙速度 1.5 倍。</p>"));
        assertEquals("寶可夢活動獎勵：2026/12/7 04:00，幫忙速度 1.5 倍。",source.publicBody(numbers).path("body").asText());
    }
}
