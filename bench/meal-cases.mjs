// Fixed before collecting scores. Dates are game-local in the week of 2026-11-30.
// Members use [species, level, ingredient slot B index, ingredient slot C index].
export const cases=[
  ['茶与蔬菜汁','dessert',0,24,'EMBER_GINGER_TEA',18,[[20,32,0,0],[51,39,0,0],[104,28,0,0],[7,25,0,0],[25,34,1,0]],{apple:7,tomato:15,ginger:8,milk:12,honey:7},{STALWART_VEGETABLE_JUICE:13}],
  ['牛奶与肉排','curry',1,27,'HEARTY_CHEESEBURGER_CURRY',23,[[6,43,0,0],[9,35,0,0],[39,24,0,0],[19,22,0,0],[56,33,1,0]],{sausage:13,milk:6,apple:20,honey:11,mushroom:3},{BEANBURGER_CURRY:35,SIMPLE_CHOWDER:11}],
  ['豆腐沙拉','salad',2,30,'WATER_VEIL_TOFU_SALAD',12,[[76,52,0,0],[71,41,0,0],[37,32,0,0],[69,26,0,0],[10,34,1,0]],{soy:18,tomato:6,apple:10,herb:11,oil:5},{SNOOZY_TOMATO_SALAD:30,HEAT_WAVE_TOFU_SALAD:21}],
  ['苹果派与可可','dessert',3,33,'LUCKY_CHANT_APPLE_PIE',34,[[26,52,0,0],[8,42,1,0],[35,35,0,0],[54,38,1,0],[133,45,0,0]],{apple:19,milk:14,cacao:12,honey:19,ginger:4},{FANCY_APPLE_JUICE:45,WARM_MOOMOO_MILK:20}],
  ['双重预留','curry',1,39,'SOFT_POTATO_CHOWDER',28,[[9,60,1,0],[75,43,1,0],[57,48,1,0],[122,44,1,0],[52,30,0,0]],{milk:23,potato:13,mushroom:8,sausage:17,cacao:11,tail:7},{SIMPLE_CHOWDER:42,BEANBURGER_CURRY:24},{minimum:{tail:5},reserve:'SIMPLE_CHOWDER'}],
  ['番茄牛奶沙拉','salad',4,36,'MOOMOO_CAPRESE_SALAD',39,[[134,61,0,0],[95,53,0,0],[81,44,0,0],[160,45,1,0],[50,36,0,0]],{milk:28,tomato:10,oil:8,sausage:22,apple:13},{SNOW_CLOAK_CAESAR_SALAD:51,BEAN_HAM_SALAD:70}],
  ['可可和蛋白饮','dessert',0,45,'HUSTLE_PROTEIN_SMOOTHIE',31,[[85,54,1,0],[55,51,0,0],[74,38,0,0],[20,60,1,1],[38,48,0,0]],{soy:21,cacao:5,apple:18,honey:22,egg:14,milk:7},{CLOUD_NINE_SOY_CAKE:19,FANCY_APPLE_JUICE:46},{plus:20}],
  ['番茄香草咖哩','curry',3,51,'SOLAR_POWER_TOMATO_CURRY',48,[[94,61,0,0],[59,52,0,0],[51,45,0,0],[70,42,0,0],[149,65,1,1]],{tomato:27,herb:9,sausage:22,potato:17,corn:13,ginger:11},{MELTY_OMELETTE_CURRY:35,BEANBURGER_CURRY:26},{camp:true}],
  ['玉米与食用油','salad',5,40,'FURY_ATTACK_CORN_SALAD',8,[[28,62,1,1],[82,51,0,0],[147,45,1,0],[39,35,1,0],[36,45,0,0]],{corn:10,oil:5,apple:26,honey:17,pumpkin:18,milk:15},{CALM_MIND_FRUIT_SALAD:52,FANCY_APPLE_SALAD:24},{plus:9}],
  ['周末蜂蜜可可','dessert',5,57,'SWEET_SCENT_CHOCOLATE_CAKE',54,[[3,66,0,1],[152,45,0,0],[7,38,1,0],[40,64,0,2],[127,55,1,0]],{honey:31,cacao:11,milk:15,apple:26,egg:17,ginger:19},{LOVELY_KISS_SMOOTHIE:36,STEADFAST_GINGER_COOKIES:48},{minimum:{egg:5}}],
];
