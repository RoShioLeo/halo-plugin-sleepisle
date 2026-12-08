package cloud.lemonslice.sleepisle;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.text.Normalizer;
import java.util.List;
import java.util.function.Function;
import java.util.regex.Pattern;

/** Calculation rules derived from official text and time metadata. */
final class CalendarTeamRules {
    private static final Pattern SKILL_WEEK = Pattern.compile(
        "^(?:[〖【][^〗】]+[〗】])?[「『]?強化發動!技能週(?:vol\\.\\d+)?[」』]?$", Pattern.CASE_INSENSITIVE);
    private static final Pattern ALL_AREAS = Pattern.compile("(?m)^[〖【]活動營地[〗】]\\s*[・•]?所有營地\\s*$");
    private static final Pattern ALL_DAYS = Pattern.compile("(?m)^[〖【]所有日子[〗】]\\s*\\n");
    private static final Pattern NEXT_SECTION = Pattern.compile("(?m)^[〖【]");
    private static final Pattern SKILL_CHANCE = Pattern.compile(
        "(?m)^[・•]?專長為「技能」的幫手寶可夢的主技能發動機率(?:會是|變成|為)(\\d+(?:\\.\\d+)?)倍。?$");
    private static final Pattern SKILL_LEVEL = Pattern.compile(
        "(?m)^[・•]?專長為「技能」的幫手寶可夢發動主技能時,主技能等級\\+(\\d{1,9})。?$");
    private static final List<Function<JsonNode,ObjectNode>> ADAPTERS = List.of(CalendarTeamRules::skillWeek);

    private CalendarTeamRules() {}

    static ArrayNode fromOfficial(JsonNode article) {
        var rules = CalendarSource.JSON.createArrayNode();
        if (CalendarSource.articleUrl(article.path("source").path("url").asText()) == null) return rules;
        for (var adapter : ADAPTERS) {
            var rule = adapter.apply(article);
            if (rule != null) rules.add(rule);
        }
        return rules;
    }

    private static ObjectNode skillWeek(JsonNode article) {
        String title = compact(article.path("rawTitle").asText(article.path("title").asText()));
        if (!SKILL_WEEK.matcher(title).matches()) return null;
        String body = compact(article.path("originalBody").asText(article.path("body").asText()));
        if (!ALL_AREAS.matcher(body).find()) return null;

        var allDays = ALL_DAYS.matcher(body);
        if (!allDays.find()) return null;
        var next = NEXT_SECTION.matcher(body);
        String rewards = body.substring(allDays.end(), next.find(allDays.end()) ? next.start() : body.length());
        var modifiers = CalendarSource.JSON.createArrayNode();
        var chance = SKILL_CHANCE.matcher(rewards);
        if (chance.find()) {
            double value = Double.parseDouble(chance.group(1));
            if (Double.isFinite(value) && value > 1)
                modifiers.addObject().put("type","skillTriggerMultiplier").put("value",value);
        }
        var level = SKILL_LEVEL.matcher(rewards);
        if (level.find()) {
            int value = Integer.parseInt(level.group(1));
            if (value > 0) modifiers.addObject().put("type","skillLevelBonus").put("value",value);
        }
        if (modifiers.isEmpty()) return null;

        var periods = CalendarSource.JSON.createArrayNode();
        for (var period : article.path("periods")) {
            String label = period.path("label").asText();
            if (period.path("id").asText().matches("p\\d+") && (label.equals("舉辦期間") || label.equals("活動期間")))
                periods.add(period.deepCopy());
        }
        if (periods.isEmpty()) return null;

        var rule = CalendarSource.JSON.createObjectNode();
        rule.put("id","skill-week").put("label","技能周");
        rule.putArray("specialties").add("Skills").add("All");
        rule.putArray("islands");
        rule.set("periods",periods);
        rule.set("modifiers",modifiers);
        return rule;
    }

    private static String compact(String text) {
        return Normalizer.normalize(text,Normalizer.Form.NFKC).replaceAll("\\h+","");
    }
}
