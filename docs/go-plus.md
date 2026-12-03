# GO Plus+ 额外帮手

组队页提供 GO Plus+ 开关与 1–20 级友好度调节，默认关闭。睡帽皮卡丘单独计算，不占五人队伍位置，不参加锁定、换人或团队技能加成。设置随账号存档及备份保存，关闭后保留已选等级。

树果计入当前队伍与候选队伍的能量；苹果、可可和蜂蜜合并到普通帮忙的稳定食材供给，因此也用于队伍料理、食材收益和备餐预测。预计产出不写入真实背包。未计转补给站奖励。

等级参数来自固定版本 [MemberProfile.ts](https://github.com/nitoyon/pokesleep-tool/blob/660dcbdcfe848bde02cd6ee1f7f162cc264401f3/src/util/Team/MemberProfile.ts#L145)：3 级解锁苹果，9 级可可，19 级蜂蜜；11 级增加树果数量，13 / 17 级增加苹果 / 可可数量。各级帮忙间隔与携带上限在独立模块 `web/core/go-plus.js` 中计算。

按同一来源的 [Help.ts](https://github.com/nitoyon/pokesleep-tool/blob/660dcbdcfe848bde02cd6ee1f7f162cc264401f3/src/util/Team/Help/Help.ts#L312)，使用固定基础间隔，满包后停止，不套普通宝可梦的活力倍率、好营地提速、帮手奖励、EX 提速 / 携带量或额外食材。树果沿用岛屿、喜爱树果及 EX 树果能量规则。

收取损失采用本项目现有近似：白天 15.5 小时按设置的收取间隔收取，夜间 8.5 小时不收取；按平均占包量截断树果与食材产出。这是期望估算，并非逐次掉落模拟。

设备提供额外皮卡丘的说明见 [GO Plus+ 官方网站](https://www.pokemongoplusplus.com/en/sleep/)。参考代码的 MIT 许可与署名见 [NOTICE](../NOTICE.md)。
