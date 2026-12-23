package cloud.lemonslice.sleepisle;

import static cloud.lemonslice.sleepisle.CalendarSourceTest.URL;
import static cloud.lemonslice.sleepisle.CalendarSourceTest.body;
import static cloud.lemonslice.sleepisle.CalendarSourceTest.html;
import static cloud.lemonslice.sleepisle.CalendarSourceTest.time;
import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.junit.jupiter.api.Test;

class CalendarTeamRulesTest {
    private final CalendarSource source = new CalendarSource();

    private ObjectNode parse(String areas, String rewards) {
        String content=body()+"<p>【活動營地】<br>・"+areas+"</p><h1>獎勵</h1><p>【所有日子】<br>"+rewards+"</p>";
        return source.parse(URL,html(content).replace("第41次「好眠日」","「測試活動」"));
    }

    private static JsonNode modifier(JsonNode rule, String type) {
        for (var item:rule.path("modifiers")) if(type.equals(item.path("type").asText()))return item;
        return null;
    }

    @Test void distinguishesElectricGrassAndDragonFavorites() {
        for (var row : new String[][]{{"萄葡果","電","grepa"},{"金枕果","草","durin"},{"番荔果","龍","yache"}}) {
            var article=parse("萌綠之島","・活動營地的「這週的卡比獸喜歡的樹果」中，必定會有1種樹果是"
                +row[0]+"（"+row[1]+"屬性），另外2種樹果會隨機決定。");
            var rules=CalendarSource.publicArticle(article).path("teamRules");
            assertEquals(1,rules.size(),row[0]);
            assertEquals(row[2],modifier(rules.get(0),"favoriteBerry").path("value").asText());
        }
    }

    @Test void holidayUsesTheRewardTargetAndNeverAssumesAnExpertMainBerry() {
        var article=parse("萌綠之島、 萌綠之島EX","""
            ・冰屬性幫手寶可夢在幫忙時撿來的食材數量會增加1個。<br>
            ・冰屬性幫手寶可夢的主技能發動機率會是1.25倍。<br>
            ・冰屬性幫手寶可夢發動主技能時，主技能等級+3。<br>
            ・透過主技能獲得的夢之碎片數量變成2倍。<br>
            ・活動營地的「這週的卡比獸喜歡的樹果」中，必定會有1種樹果是莓莓果（冰屬性），另外2種樹果會隨機決定。<br>
            【12/25】<br>・睡眠研究後的夢之碎片獲得量變成3倍。
            """);
        var rules=CalendarSource.publicArticle(article).path("teamRules");
        assertEquals(2,rules.size());
        var helper=rules.get(0);
        assertEquals("ice",helper.path("pokemonType").asText());
        assertEquals("[\"greengrass\",\"greengrass-ex\"]",helper.path("islands").toString());
        assertEquals(1,modifier(helper,"ingredientBonus").path("value").asInt());
        assertEquals(1.25,modifier(helper,"skillTriggerMultiplier").path("value").asDouble());
        assertEquals(3,modifier(helper,"skillLevelBonus").path("value").asInt());
        var field=rules.get(1);
        assertEquals("field",field.path("scope").asText());
        assertEquals("rawst",modifier(field,"favoriteBerry").path("value").asText());
        assertNull(modifier(field,"mainBerry"));
        assertEquals(2,modifier(field,"shardMultiplier").path("value").asInt());
    }

    @Test void agentCallsRequireCompleteEvidenceAndCannotInventScopeOrValues() {
        String line="・冰屬性幫手寶可夢的主技能觸發機率將提升至1.25倍。";
        var article=parse("萌綠之島",line);
        assertFalse(article.has("teamRules"));
        var proposal=new CalendarSourceTest().result();
        var calls=proposal.putArray("teamActions");
        calls.addObject().put("op","setTeamModifier").put("type","skillTriggerMultiplier")
            .put("sourceText",line).put("value",99).put("pokemonType","fire");
        calls.addObject().put("op","setTeamModifier").put("type","ingredientBonus")
            .put("sourceText","所有幫手寶可夢在幫忙時撿來的食材數量會增加5個。");
        var compiled=source.enrich(article,proposal);
        assertEquals(1,compiled.path("teamRules").size());
        var rule=compiled.path("teamRules").get(0);
        assertEquals("ice",rule.path("pokemonType").asText());
        assertEquals(1.25,modifier(rule,"skillTriggerMultiplier").path("value").asDouble());
        assertEquals(1,rule.path("modifiers").size());
        assertFalse(compiled.path("reviewIssues").isEmpty());
        assertFalse(CalendarSource.publicArticle(compiled).has("teamActions"));
        assertFalse(parse("未知島嶼",line).has("teamRules"));
        assertFalse(parse("所有營地","・所有幫手寶可夢的主技能發動機率變成99倍。").has("teamRules"));
        assertFalse(parse("所有營地","・未定屬性幫手寶可夢發動主技能時，主技能等級+3。").has("teamRules"));
    }

    @Test void differentWeeksAndExpertSitesUseOnlyTheirOwnBonuses() {
        var periods="<p>【活動期間】<br>・第1週："+time(1795406400L,true)+"～"+time(1796011199L,true)
            +"<br>・第2週："+time(1796011200L,true)+"～"+time(1796615999L,true)+"</p>";
        var article=source.parse(URL,html(periods+"""
            <p>【活動營地】<br>萌綠之島、 萌綠之島EX</p><h1>獎勵</h1><p>【所有日子】<br>
            ・幽靈屬性幫手寶可夢的主技能發動機率會是1.25倍。<br>
            【第1週（11/23～11/29）】<br>・所有幫手寶可夢的持有上限會增加8個。<br>
            【第2週（11/30～12/6）】<br>・所有幫手寶可夢的持有上限會增加15個。</p>
            <h2>關於EX模式時的獎勵</h2>
            <p>・活動營地的「這週的卡比獸喜歡的樹果：主樹果」必定會是墨莓果，而「這週的卡比獸喜歡的樹果：副樹果」則會隨機決定。</p>
            """));
        var rules=article.path("teamRules");
        assertEquals(4,rules.size());
        assertEquals(2,rules.get(0).path("periods").size());
        for(int i=1;i<=2;i++){
            assertEquals(article.path("periods").get(i-1),rules.get(i).path("periods").get(0));
            assertEquals(i==1?8:15,modifier(rules.get(i),"carryBonus").path("value").asInt());
        }
        assertEquals("[\"greengrass-ex\"]",rules.get(3).path("islands").toString());
        assertEquals("bluk",modifier(rules.get(3),"mainBerry").path("value").asText());
        var edits=CalendarEdits.empty();
        var entry=edits.withObject("entries").putObject(article.path("id").asText());
        entry.put("overridePeriods",true).putArray("periods").addObject().put("id","corrected");
        var corrected=CalendarEdits.apply(edits,article);
        assertEquals(2,corrected.path("teamRules").size());
        assertEquals("corrected",corrected.path("teamRules").get(0).path("periods").get(0).path("id").asText());
        entry.put("hidden",true);
        assertNull(CalendarEdits.apply(edits,article));
        assertEquals(4,article.path("teamRules").size());
    }

    @Test void specialFoodRecipeAndFillerRulesStaySeparate() {
        var article=parse("所有營地","""
            ・企畫期間，卡比獸想吃的料理會是「所有料理！」，研究者可製作所有的料理。<br>
            ・專長為食材的幫手寶可夢在幫忙時撿來的食材數量會增加1個，並且會額外獲得1個「一口堅果」。<br>
            ・製作食譜裡含有「一口堅果」的料理時，從食譜指定的食材份量獲得的能量會變成1.5倍。<br>
            ・作為額外食材使用的每1個「一口堅果」可獲得的能量會變成1.5倍。<br>
            ・鍋子容量（可放的食材數量上限）增加30。
            """);
        var rules=article.path("teamRules");
        var field=rules.get(0);
        assertEquals("all",modifier(field,"dishType").path("value").asText());
        assertEquals(30,modifier(field,"potBonus").path("value").asInt());
        assertEquals("nut",modifier(field,"recipeIngredientMultiplier").path("ingredient").asText());
        assertEquals(1.5,modifier(field,"fillerIngredientMultiplier").path("value").asDouble());
        assertEquals(1,modifier(rules.get(1),"ingredientBonus").path("value").asInt());
        assertEquals("nut",modifier(rules.get(1),"extraIngredient").path("ingredient").asText());
    }
}
