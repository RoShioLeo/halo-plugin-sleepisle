// Second, held-out suite. Fix all inputs before scoring. Each member specifies
// the species, level, and the chosen second/third ingredient slot.
export const arrivalSeed=20261203;
export const cases=[
  ['炸肉排与洋油','curry',0,24,'DROUGHT_KATSU_CURRY',25,[[160,44,1,0],[454,37,0,0],[6,29,1,0],[25,32,1,0],[175,22,0,0]],{sausage:14,oil:8,apple:11,egg:6,ginger:3},{BEANBURGER_CURRY:41,FANCY_APPLE_CURRY:9}],
  ['苹果起司与牛奶','salad',1,29,'DAZZLING_APPLE_CHEESE_SALAD',16,[[26,47,0,0],[196,33,0,0],[82,36,0,0],[36,26,1,0],[95,31,1,0]],{apple:22,milk:13,oil:5,tomato:7,sausage:10},{FANCY_APPLE_SALAD:33,SNOW_CLOAK_CAESAR_SALAD:24},{plus:11}],
  ['豆香蛋糕与蜂蜜','dessert',2,30,'CLOUD_NINE_SOY_CAKE',30,[[242,51,0,0],[76,46,0,0],[214,35,0,0],[20,39,1,0],[175,23,0,0]],{egg:11,soy:10,honey:14,apple:9,cacao:4},{CRAFT_SODA_POP:22,FANCY_APPLE_JUICE:36}],
  ['蘑菇孢子与洋芋','curry',3,36,'SPORE_MUSHROOM_CURRY',47,[[195,57,1,0],[94,52,1,0],[122,45,1,0],[9,29,0,0],[57,37,1,0]],{mushroom:19,potato:14,milk:12,herb:5,tomato:9,sausage:6},{SOFT_POTATO_CHOWDER:29,SIMPLE_CHOWDER:19},{minimum:{potato:3}}],
  ['巧克力塔与苹果汁','dessert',4,33,'PETAL_DANCE_CHOCOLATE_TART',41,[[55,42,0,0],[127,48,1,0],[202,33,0,0],[134,40,1,0],[157,30,1,0]],{apple:16,cacao:15,milk:9,honey:10,ginger:5},{FANCY_APPLE_JUICE:53,WARM_MOOMOO_MILK:27}],
  ['蛮力沙拉与预留','salad',5,41,'SUPERPOWER_EXTREME_SALAD',33,[[6,55,1,0],[115,54,1,0],[242,43,0,0],[24,60,1,0],[76,38,1,0]],{sausage:19,ginger:10,egg:9,potato:8,soy:15,milk:8},{BEAN_HAM_SALAD:45,GLUTTONY_POTATO_SALAD:28},{reserve:'BEAN_HAM_SALAD'}],
  ['玉米浓汤与大锅','curry',0,45,'LIMBER_CORN_STEW',36,[[760,62,0,0],[71,45,1,0],[9,49,0,0],[149,54,1,0],[105,40,0,0]],{corn:18,milk:12,potato:9,herb:16,ginger:11,tomato:14},{SIMPLE_CHOWDER:56,SOLAR_POWER_TOMATO_CURRY:31},{camp:true}],
  ['生姜香草沙拉','salad',3,38,'OVERHEAT_GINGER_SALAD',26,[[229,46,1,0],[51,43,0,0],[248,60,0,1],[59,51,0,0],[365,36,1,0]],{herb:21,ginger:17,tomato:12,oil:9,sausage:13},{SNOOZY_TOMATO_SALAD:43,BEAN_HAM_SALAD:70}],
  ['周末爆米花','dessert',5,27,'EXPLOSION_POPCORN',49,[[760,60,0,1],[448,42,0,0],[134,47,0,0],[282,44,1,0],[147,38,1,0]],{corn:25,oil:21,milk:19,apple:16,herb:8},{WARM_MOOMOO_MILK:46,LUCKY_CHANT_APPLE_PIE:34},{plus:18}],
  ['健美豆子与蛋','curry',2,43,'BULK_UP_BEAN_CURRY',38,[[85,57,0,0],[24,52,1,0],[181,58,1,0],[59,40,1,0],[185,45,1,0]],{soy:19,sausage:12,herb:9,egg:10,tomato:13,apple:7},{MELTY_OMELETTE_CURRY:39,BEANBURGER_CURRY:25},{minimum:{egg:2}}],
];
