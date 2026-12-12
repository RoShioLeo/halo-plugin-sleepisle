package cloud.lemonslice.sleepisle;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.text.Normalizer;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/** Only the official reward section supplies targets, values and timing. */
final class CalendarTeamRules {
    static final int VERSION = 1;
    private static final Map<String,String> ISLANDS = Map.of(
        "萌綠之島","greengrass", "天青沙灘","cyan", "灰褐洞窟","taupe", "白花雪原","snowdrop",
        "寶藍湖畔","lapis", "黃金舊發電廠","powerplant", "琥褐溪谷","amber",
        "萌綠之島EX","greengrass-ex", "天青沙灘EX","cyan-ex");
    private static final List<String> ALL = List.of("Berries","Ingredients","Skills","All");
    private static final Map<String,String> SPECIALTIES = Map.of("技能","Skills","食材","Ingredients","樹果","Berries");
    private static final Map<String,String> TYPES = Map.ofEntries(
        Map.entry("一般","normal"), Map.entry("火","fire"), Map.entry("水","water"),
        Map.entry("電","electric"), Map.entry("草","grass"), Map.entry("冰","ice"),
        Map.entry("格鬥","fighting"), Map.entry("毒","poison"), Map.entry("地面","ground"),
        Map.entry("飛行","flying"), Map.entry("超能力","psychic"), Map.entry("蟲","bug"),
        Map.entry("岩石","rock"), Map.entry("幽靈","ghost"), Map.entry("龍","dragon"),
        Map.entry("惡","dark"), Map.entry("鋼","steel"), Map.entry("妖精","fairy"));
    private static final Map<String,String> BERRIES = Map.ofEntries(
        Map.entry("柿仔果","persim"), Map.entry("蘋野果","leppa"), Map.entry("橙橙果","oran"),
        Map.entry("金枕果","grepa"), Map.entry("金玉果","durin"), Map.entry("莓莓果","rawst"),
        Map.entry("櫻子果","cheri"), Map.entry("零餘果","chesto"), Map.entry("勿花果","figy"),
        Map.entry("椰木果","pamtre"), Map.entry("芒芒果","mago"), Map.entry("木子果","lum"),
        Map.entry("文柚果","sitrus"), Map.entry("墨莓果","bluk"), Map.entry("番荔果","yache"),
        Map.entry("釋陀果","yache"), Map.entry("異奇果","wiki"), Map.entry("靛莓果","belue"), Map.entry("桃桃果","pecha"));
    private static final Map<String,String> DISHES = Map.of("咖哩、濃湯","curry","沙拉","salad","點心、飲料","dessert");
    private static final Pattern WEEK = Pattern.compile("^【第([1-9])週(?:\\((\\d{1,2}/\\d{1,2})[~～至-](\\d{1,2}/\\d{1,2})\\))?】");
    private static final Pattern TARGET = Pattern.compile("^(所有|專長為「?(技能|食材|樹果)」?的|([\\p{IsHan}]{1,4})屬性)幫手寶可夢");
    private static final Pattern FAVORITE = Pattern.compile(
        "活動營地的「這週的卡比獸喜歡的樹果」中,必定會有1種樹果是([^()]+果)\\(([^()]+)屬性\\),另外的?2種樹果會隨機決定");
    private static final Pattern MAIN_BERRY = Pattern.compile(
        "活動營地的「這週的卡比獸喜歡的樹果:主樹果」必定會是([^(),]+果)(?:\\(([^()]+)屬性\\))?,而「這週的卡比獸喜歡的樹果:副樹果」則會隨機決定");
    private static final Pattern DISH = Pattern.compile("料理必定會是「([^」]+)」");
    private static final Pattern EXTRA_FOOD = Pattern.compile(
        "在幫忙時撿來的食材數量會增加([1-5])個,並且會額外獲得([1-5])個「([^」]+)」");
    private static final Pattern RECIPE_FOOD = Pattern.compile(
        "製作食譜裡含有「([^」]+)」的料理時,從食譜指定的食材份量獲得的能量會變成([12](?:\\.\\d{1,3})?)倍");
    private static final Pattern FILLER_FOOD = Pattern.compile(
        "作為額外食材使用的每1個「([^」]+)」可獲得的能量會變成([12](?:\\.\\d{1,3})?)倍");
    private static final String MULTIPLIER = "([1-3](?:\\.\\d{1,3})?)倍";
    private static final String ADD = "(?:會?增加|\\+)([1-9]\\d?)個?";
    private static final String CARRY = "(?:,其樹果、食材的|的)?持有上限";
    private static final List<Effect> EFFECTS = List.of(
        new Effect("skillTriggerMultiplier","的主技能發動機率(?:會是|變成|為)"+MULTIPLIER,3),
        new Effect("skillLevelBonus","發動主技能時,主技能等級"+ADD,7),
        new Effect("ingredientBonus","在幫忙時撿來的食材數量"+ADD,5),
        new Effect("berryBonus","在幫忙時撿來的樹果數量"+ADD,5),
        new Effect("carryBonus",CARRY+ADD,50),
        new Effect("carryMultiplier",CARRY+"變成"+MULTIPLIER,3));
    private static final List<Effect> FIELD_EFFECTS = List.of(
        new Effect("cookingMultiplier","(?:料理的最終能量為|透過料理可獲得的能量會變成)"+MULTIPLIER+
            "(?:\\(漂亮成功時為[\\d.]+倍,在週日漂亮成功時為[\\d.]+倍\\))?",3),
        new Effect("potMultiplier","鍋子容量(?:\\(可放的食材數量上限\\))?變成"+MULTIPLIER+"(?:\\(週日為[\\d.]+倍\\))?",3),
        new Effect("potBonus","鍋子容量(?:\\(可放的食材數量上限\\))?"+ADD,99),
        new Effect("shardMultiplier","透過主技能獲得的夢之碎片數量變成"+MULTIPLIER,3),
        new Effect("skillIngredientMultiplier","透過主技能獲得的食材數量變成"+MULTIPLIER,3));

    private record Effect(String type, Pattern phrase, int limit) {
        Effect(String type, String phrase, int limit) { this(type,Pattern.compile(phrase),limit); }

        ObjectNode match(String text) {
            var match = phrase.matcher(text);
            if (!match.matches()) return null;
            double value = Double.parseDouble(match.group(1));
            if (value > limit || (type.endsWith("Multiplier") && value <= 1)) return null;
            var modifier = CalendarSource.JSON.createObjectNode().put("type",type);
            if (value == Math.rint(value)) modifier.put("value",(int)value);
            else modifier.put("value",value);
            return modifier;
        }
    }

    /** Week zero applies to every confirmed event window, never mission or shop dates. */
    private record Scope(int week, List<String> islands, String specialty, String pokemonType) {}
    private record Action(String text, String type) {}

    private static final class Ingredients {
        static final Map<String,String> IDS = load();
        private static Map<String,String> load() {
            var names = new LinkedHashMap<String,String>();
            try(var stream=CalendarTeamRules.class.getResourceAsStream("/web/data/catalog.json")){
                if (stream==null) return Map.of();
                for (var item:CalendarSource.JSON.readTree(stream).path("ingredients")) {
                    String id=item.path("id").asText();
                    names.put(item.path("name").asText(),id);
                    for (var alias:item.path("aliases")) names.put(alias.asText(),id);
                }
                return names;
            } catch (java.io.IOException unavailable) {
                return Map.of();
            }
        }
    }

    private CalendarTeamRules() {}

    static String toolInstructions() {
        return """
            可选操作 teamActions 数组。每条使用 {"op":"setTeamModifier","type":"规则名","sourceText":"官方奖励原文完整一行"}。
            可用规则 skillTriggerMultiplier、skillLevelBonus、ingredientBonus、berryBonus、carryBonus、carryMultiplier、
            favoriteBerry、mainBerry、dishType、cookingMultiplier、potMultiplier、potBonus、shardMultiplier、skillIngredientMultiplier、
            extraIngredient、recipeIngredientMultiplier、fillerIngredientMultiplier。
            仅引用奖励段中明确的组队效果，保留原语言、数字、单位和对象。每条最多 200 字，最多 24 条。
            普通帮忙食材和主技能食材分开。遇见率、任务、礼包和睡眠研究奖励不用于产出计算。
            工具根据官方原文核定数值、日期和营地。条件不明确时写入 reviewIssues。
            """;
    }

    /** Resolve structured calls locally so JSON-only providers and older caches work too. */
    private static LinkedHashSet<Action> requests(ObjectNode article, JsonNode actions) {
        var requested = new LinkedHashSet<Action>();
        if (actions != null && actions.isArray()) {
            int count = 0;
            for (var call : actions) {
                if (++count > 24) break;
                String text = call.path("sourceText").asText("");
                if (!"setTeamModifier".equals(call.path("op").asText()) || text.isBlank() || text.length()>200) {
                    review(article);
                    continue;
                }
                requested.add(new Action(cleanLine(text),call.path("type").asText()));
            }
        }
        return requested;
    }

    static void compile(ObjectNode article, JsonNode actions) {
        article.put("teamRuleVersion",VERSION);
        article.remove("teamRules");
        if (CalendarSource.articleUrl(article.path("source").path("url").asText()) == null) return;
        var requested = requests(article,actions);
        var periods = CalendarSource.JSON.createArrayNode();
        for (var period : article.path("periods")) {
            if (period.path("id").asText().matches("p\\d+") && CalendarSource.isScheduleLabel(period.path("label").asText()))
                periods.add(period);
        }
        if (periods.isEmpty()) {
            if(!requested.isEmpty()) review(article);
            return;
        }
        String body = article.path("originalBody").asText(article.path("body").asText());
        List<String> lines = Normalizer.normalize(body,Normalizer.Form.NFKC).replaceAll("\\h+","")
            .replace('〖','【').replace('〗','】').lines().filter(line->!line.isBlank()).toList();
        var islands = islands(lines);
        int rewardStart = lines.indexOf("獎勵");
        // Legacy skill-week snapshots may start at the all-days heading.
        boolean skillWeek = article.path("rawTitle").asText().contains("技能週");
        if (islands==null || (rewardStart < 0 && !(skillWeek && islands.isEmpty()))) {
            if(!requested.isEmpty()) review(article);
            return;
        }
        var groups = new LinkedHashMap<Scope,ArrayNode>();
        int week = -1;
        boolean expertOnly = false;
        for (int i=rewardStart+1; i<lines.size(); i++) {
            String line = lines.get(i);
            if (line.startsWith("【")) {
                week = rewardWeek(line,periods);
                expertOnly = false;
                continue;
            }
            if (line.equals("關於EX模式時的獎勵")) {
                expertOnly = true;
                week = 0;
                continue;
            }
            if (line.equals("機率提升") || line.equals("注意事項") || line.equals("各項目詳情")) break;
            if (week < 0 || !line.matches("^[・•].{1,200}$")) continue;
            String text = cleanLine(line);
            var selected = islands;
            if (expertOnly) {
                selected = (islands.isEmpty() ? ISLANDS.values().stream() : islands.stream())
                    .filter(name->name.endsWith("-ex")).sorted().toList();
                if (selected.isEmpty()) continue;
            }
            var target = TARGET.matcher(text);
            String phrase = text, specialty = null, pokemonType = null;
            boolean helper = target.find();
            if (helper) {
                phrase = text.substring(target.end());
                specialty = target.group(2)==null ? null : SPECIALTIES.get(target.group(2));
                if (target.group(3)!=null) {
                    pokemonType = TYPES.get(target.group(3));
                    if (pokemonType == null) continue;
                }
            }
            var modifier = identify(phrase,helper,expertOnly);
            if (modifier == null && !requested.isEmpty()) {
                // An agent can resolve alternative wording, but never provide arbitrary numbers or scope.
                String variant = phrase.replace("觸發機率","發動機率").replace("發動機率將提升至","發動機率為")
                    .replace("發動機率提高為","發動機率為").replace("將變為","變成").replace("額外增加","增加")
                    .replace("帶回的","撿來的").replace("等級提高","等級增加");
                var candidate = identify(variant,helper,expertOnly);
                if (candidate != null && requested.contains(new Action(text,candidate.path("type").asText())))
                    modifier = candidate;
            }
            if (modifier == null) continue;
            requested.remove(new Action(text,modifier.path("type").asText()));
            var scope = new Scope(week,selected,helper ? specialty : "field",pokemonType);
            var modifiers = groups.computeIfAbsent(scope, ignored->CalendarSource.JSON.createArrayNode());
            if (modifier.has("ordinaryBonus") && modifiers.size()<11) {
                modifiers.addObject().put("type","ingredientBonus").put("value",modifier.remove("ordinaryBonus").asInt());
                requested.remove(new Action(text,"ingredientBonus"));
            }
            if (modifiers.size()<12) modifiers.add(modifier);
        }
        if (!requested.isEmpty()) review(article);
        if (groups.isEmpty()) return;
        emitRules(article,groups,periods,skillWeek);
    }

    private static int rewardWeek(String line, ArrayNode periods) {
        if (line.equals("【所有日子】")) return 0;
        var phase=WEEK.matcher(line);
        if (!phase.find()) return -1;
        int index=Integer.parseInt(phase.group(1));
        if (index>periods.size()) return -1;
        var period=periods.get(index-1);
        if (!"local".equals(period.path("timeBasis").asText())) return -1;
        try {
            var start=LocalDateTime.parse(period.path("startsAt").asText()).toLocalDate();
            var last=LocalDateTime.parse(period.path("endsAt").asText()).toLocalDate().minusDays(1);
            if (!start.plusDays(6).equals(last)) return -1;
            if (phase.group(2)!=null && (!phase.group(2).equals(start.getMonthValue()+"/"+start.getDayOfMonth())
                || !phase.group(3).equals(last.getMonthValue()+"/"+last.getDayOfMonth()))) return -1;
            return index;
        } catch (java.time.DateTimeException invalid) {
            return -1;
        }
    }

    private static void emitRules(ObjectNode article, Map<Scope,ArrayNode> groups, ArrayNode periods, boolean skillWeek) {
        var rules=article.putArray("teamRules");
        String label=skillWeek ? "技能周" : label(article);
        for (var entry : groups.entrySet()) {
            if (rules.size()>=12) break;
            var scope = entry.getKey();
            String id = skillWeek && rules.isEmpty() ? "skill-week" : article.path("id").asText()+"-"+rules.size();
            var rule = rules.addObject().put("id",id).put("label",label);
            if (scope.pokemonType()!=null) rule.put("pokemonType",scope.pokemonType());
            else if ("field".equals(scope.specialty())) rule.put("scope","field");
            else if (scope.specialty()!=null) rule.putArray("specialties").add(scope.specialty()).add("All");
            else ALL.forEach(rule.putArray("specialties")::add);
            scope.islands().forEach(rule.putArray("islands")::add);
            rule.put("week",scope.week());
            if (scope.week()==0) rule.set("periods",periods.deepCopy());
            else rule.putArray("periods").add(periods.get(scope.week()-1).deepCopy());
            rule.set("modifiers",entry.getValue());
        }
    }

    private static String cleanLine(String text) {
        return Normalizer.normalize(text,Normalizer.Form.NFKC).replaceAll("\\s+","")
            .replaceFirst("^[・•]","").replaceFirst("。$","");
    }

    static String label(JsonNode article) {
        String title = article.path("displayTitle").asText(article.path("title").asText());
        String shortName = title.replaceFirst("^[【〖][^】〗]+[】〗]","").replaceAll("[「」『』]","")
            .replaceFirst("[：:].*$","").replaceFirst("(?i)vol\\.\\d+$","").strip();
        return shortName.isEmpty() ? "活动" : CalendarSource.clip(shortName,24);
    }

    private static void review(ObjectNode article) {
        var issues=article.withArray("reviewIssues");
        String message="部分组队加成与公告原文无法核对，已跳过这些操作";
        for (var issue:issues) if(message.equals(issue.asText()))return;
        if (issues.size()<12) issues.add(message);
    }

    private static List<String> islands(List<String> lines) {
        int start = lines.indexOf("【活動營地】");
        if (start==-1 || start+1>=lines.size()) return null;
        String area = lines.get(start+1).replaceFirst("^[・•]","");
        if (area.equals("所有營地")) return List.of();
        if (area.equals("第1週:所有營地") && start+2 < lines.size()
            && lines.get(start+2).matches("[・•]?第2週:所有營地")) return List.of();
        var result = new ArrayList<String>();
        for (String name : area.split("、",-1)) {
            if (!ISLANDS.containsKey(name)) return null;
            result.add(ISLANDS.get(name));
        }
        return result;
    }

    private static ObjectNode identify(String phrase, boolean helper, boolean expertOnly) {
        for (var rule : helper ? EFFECTS : FIELD_EFFECTS) {
            var matched = rule.match(phrase);
            if (matched!=null) return matched;
        }
        if (helper) {
            var extra=EXTRA_FOOD.matcher(phrase);
            if (!extra.matches()) return null;
            String id=Ingredients.IDS.get(extra.group(3));
            if (id==null) return null;
            return CalendarSource.JSON.createObjectNode().put("type","extraIngredient").put("ingredient",id)
                .put("value",Integer.parseInt(extra.group(2))).put("ordinaryBonus",Integer.parseInt(extra.group(1)));
        }
        var recipe=RECIPE_FOOD.matcher(phrase);
        var filler=FILLER_FOOD.matcher(phrase);
        if (recipe.matches() || filler.matches()) {
            var match=recipe.matches()?recipe:filler;
            String id=Ingredients.IDS.get(match.group(1));
            double value=Double.parseDouble(match.group(2));
            if (id==null || value<=1) return null;
            return CalendarSource.JSON.createObjectNode().put("type",match==recipe?"recipeIngredientMultiplier":"fillerIngredientMultiplier")
                .put("ingredient",id).put("value",value);
        }
        if (phrase.matches("企[畫劃]期間,卡比獸想吃的料理會是「所有料理!」,研究者可製作所有的料理"))
            return CalendarSource.JSON.createObjectNode().put("type","dishType").put("value","all");
        var dish = DISH.matcher(phrase);
        if (dish.matches() && DISHES.containsKey(dish.group(1)))
            return CalendarSource.JSON.createObjectNode().put("type","dishType").put("value",DISHES.get(dish.group(1)));
        var berry = (expertOnly ? MAIN_BERRY : FAVORITE).matcher(phrase);
        if (!berry.matches() || !BERRIES.containsKey(berry.group(1))) return null;
        return CalendarSource.JSON.createObjectNode().put("type",expertOnly ? "mainBerry" : "favoriteBerry")
            .put("value",BERRIES.get(berry.group(1)));
    }
}
