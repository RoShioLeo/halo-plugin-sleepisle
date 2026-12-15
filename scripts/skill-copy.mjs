// Concise display text for the skills in the pinned Chinese dataset.
// Base values and level-dependent quantities come from the catalog at runtime.
const ingredients='从已获得的食材中等概率抽取3种。';
const energy='回复量受目标性格影响。';
const cheer=energy+'活力最低的伙伴更容易被选中。';
const pot='换岛或跨周保留扩锅效果，最多增加 200 个锅位。';
const success='基础概率为周一至周六 10%、周日 30%，最多额外增加 70 个百分点。';
const help='可能选中自己。树果和食材数量不受 EX 或活动加成影响。';
const berries='树果数量取决于技能等级，与普通帮忙无关。';
const copy=['随机复制一名队员的主技能。','按自身技能等级发动，无法复制梦魇和治愈波动。'];
const draw='从特定食材中抽取一种，数量随技能等级变化。';
const undiscovered='也能抽到未发现的食材。';
const shard='同等级下，随机版平均收益为普通版的 1.25 倍，Lv.8 为 1.15 倍。';

// Omitted fields retain the source translation. An empty string suppresses a redundant hint.
export const skillCopy={
  'Ingredient Magnet S':[undefined,ingredients],
  'Ingredient Magnet S (Plus)':['随机获得食材，满足条件时额外获得食材。',ingredients],
  'Ingredient Magnet S (Present)':['随机获得食材，有机会额外获得一名队员的糖果。',ingredients],
  'Charge Energy S':['回复自身活力。','回复量受自身性格影响。'],
  'Charge Energy S (Moonlight)':['回复自身活力，有机会额外回复一名队员的活力。','回复量受自身性格影响。大成功时也可能选中自己。'],
  'Charge Strength S (Random)':['随机增加卡比兽能量。',''],
  'Charge Strength S (Stockpile)':['蓄积或喷放能量。蓄积次数越多，喷放时增加的能量越多。'],
  'Charge Strength M (Bad Dreams)':['增加卡比兽能量，降低非恶属性队员的活力。'],
  'Dream Shard Magnet S':[undefined,shard],
  'Dream Shard Magnet S (Random)':['随机获得梦之碎片。',''],
  'Dream Shard Magnet S (Aura Sphere)':['获得梦之碎片并增加卡比兽能量。',shard],
  'Energizing Cheer S':['随机为一名队员回复活力。',cheer],
  'Energizing Cheer S (Nuzzle)':['随机为一名队员回复活力，有机会触发其主技能。',cheer+'触发概率按目标在「技能等级 + 1」次帮忙内发动技能的概率计算。'],
  'Energizing Cheer S (Heal Pulse)':['随机为两名队员回复活力并让其立即帮忙，满足条件时效果增强。',cheer],
  Metronome:['随机发动一种主技能。','按自身技能等级发动。'],
  'Energy for Everyone S':['回复全队活力。',energy],
  'Energy for Everyone S (Lunar Blessing)':['回复全队活力并获得全队树果。',energy+'超能力属性队员的种类越多，树果越多。'],
  'Energy for Everyone S (Berry Juice)':['回复全队活力，有机会获得树果汁。',energy+'最多持有 5 个树果汁。'],
  'Extra Helpful S':['随机让一名队员立即帮忙。',help+'这次帮忙不会触发主技能。'],
  'Cooking Power-Up S':['增加下次料理的锅容量。',pot],
  'Cooking Power-Up S (Minus)':['增加下次料理的锅容量，满足条件时随机为一名队员回复活力。',pot+cheer],
  'Tasty Chance S':['提高料理大成功概率，持续至大成功或换岛。',success],
  'Helper Boost':['全队立即帮忙，满足条件时效果增强。','可超出携带上限，树果和食材合计最多 999 个。'],
  'Berry Burst':['获得全队树果。',berries],
  'Berry Burst (Disguise)':['获得全队树果，大成功时数量变为 3 倍。',berries+'下次调查前最多大成功一次。'],
  'Skill Copy':copy,
  'Skill Copy (Transform)':copy,
  'Skill Copy (Mimic)':copy,
  'Ingredient Draw S':[draw,undiscovered],
  'Ingredient Draw S (Super Luck)':[draw+'偶尔改为获得大量梦之碎片。',undiscovered],
  'Ingredient Draw S (Hyper Cutter)':[draw+'有机会额外获得食材。',undiscovered],
  'Cooking Assist S (Bulk Up)':['随机获得食材并提高料理大成功概率，持续至大成功或换岛。',ingredients+success],
  Versatile:['获得一名队员的糖果，Lv.6 起有机会获得更多。'],
  'Berry Burst (Draco Meteor)':['获得全队树果。龙属性队员种类越多，树果越多。','拉帝亚斯在队时，自身获得更多树果。'],
  'Berry Zone (Psystrike)':['增加卡比兽能量并展开树果领域。','领域内芒芒果的能量提高。'],
  'Cooking Advance S (Mystical Fire)':['增加下次料理的锅容量，略微提高大成功概率。',success],
  'Skillful Help S':['随机让一名队员立即帮忙，有机会触发其主技能。',help]
};
