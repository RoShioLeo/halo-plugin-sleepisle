"""Render all forty objectives, proof intervals and dated counterexamples."""
import argparse
import hashlib
import json
from collections import Counter
from fractions import Fraction as F
from pathlib import Path
from oracle_balance import oracle


def pretty(value,digits=2):
    value=F(value)
    return f'{int(value):,}' if value.denominator==1 else f'{float(value):,.{digits}f}'


def between(a,b,digits=2):
    if b is None:
        return f'≥{pretty(a,digits)}（上界待证）'
    return pretty(a,digits) if a==b else f'{pretty(a,digits)}–{pretty(b,digits)}'


def evaluate(c,cert,mode):
    rec=cert[mode];low,high=F(rec['low']),F(rec['high'])
    book=c['online'][mode]
    energy,practice,target=oracle.audit(c,book['trace'])
    assert energy==book['energy'] and abs(float(practice)-book['practice'])<1e-7 and target==book['targetXp']
    gate=''
    if mode=='balanced':
        p,t=cert['practiceNorm'],cert['targetNorm']
        if F(p['high'])>0 and F(t['high'])>0:
            observed_low=practice/F(p['high'])+F(target)/F(t['high'])
        else:
            observed_low=0
        observed_high=(practice/F(p['low'])+F(target)/F(t['low'])) if F(p['low']) and F(t['low']) else None
        lo,hi=cert['floor']
        gate='通过能量线' if energy>=hi else '未达能量线' if energy<lo else '能量线待证'
        score_low=observed_low/high if high else F(0)
        score_high=observed_high/low if low and observed_high is not None else None
        upper_bounds=[] if score_high is None else [score_high]
        # A qualifying online menu belongs to the oracle's feasible set.
        if energy>=hi and low>0:
            upper_bounds.append(F(1))
        if cert.get('relative'):
            a,b=map(F,cert['relative'])
            score_low=max(score_low,a)
            # Older certificates clipped their upper bound at one.
            if b!=1 or energy>=hi or cert.get('rawRelative'):
                upper_bounds.append(b)
        score_high=min(upper_bounds,default=None)
        scalar=between(observed_low,observed_high,4) if observed_high is not None else '待定'
        actual=f'{scalar}（能量 {energy:,} / 轮练 {pretty(practice)} / 目标 {target:,}）'
    else:
        observed={'energy':energy,'even':practice,'target':target}[mode]
        actual=pretty(observed)
        assert 0<low<=high and observed<=low
        score_low,score_high=observed/high,observed/low
    passed='通过' if score_low>F(4,5) else '未通过' if score_high is not None and score_high<=F(4,5) else '待定'
    assert score_high is None or score_low<=score_high,(c['id'],mode,score_low,score_high)
    return dict(actual=actual,low=low,high=high,score_low=score_low,score_high=score_high,passed=passed,gate=gate)


def meals(c,trace):
    rs={r['id']:r['name'] for r in c['recipes']}
    return dict(Counter(rs[m[0]] for m in trace if m))


def diagnostic(c,cert,mode):
    online=c['online'][mode]['trace'];offline=cert[mode]['trace']
    if not offline:
        return '尚无满足能量上界对应门槛的对照菜单。'
    ingredients=c['ingredients']
    rs={r['id']:r for r in c['recipes']}
    ao=oracle.audit(c,online);bo=oracle.audit(c,offline)
    target=c['target'];name=rs[target]['name']
    oc=[i for i,m in enumerate(online) if m and m[0]==target]
    bc=[i for i,m in enumerate(offline) if m and m[0]==target]
    if mode=='target':
        text=f'{name}，逐餐做 {len(oc)} 份，对照做 {len(bc)} 份，目标经验相差 {bo[2]-ao[2]:,}。'
        index=next((i for i in bc if i not in oc),None)
        if index is None and bc:
            index=max(bc,key=lambda i:offline[i][1]-(online[i][1] if i in oc else 0))
    else:
        threshold=cert['floor']
        text=f'逐餐总能量 {ao[0]:,}，对照 {bo[0]:,}。'
        if mode=='balanced':
            text+=f'能量门槛 {between(*threshold)}；轮练分 {pretty(ao[1])} 对 {pretty(bo[1])}，目标经验 {ao[2]:,} 对 {bo[2]:,}。'
        index=max(range(len(online)),key=lambda i:(offline[i][1] if offline[i] else 0)-(online[i][1] if online[i] else 0))
    if index is not None:
        def quote(m):
            if not m:
                return '空餐'
            take='、'.join(ingredients[k]['name']+'×'+str(q) for k,q in m[2].items() if q)
            return f'{rs[m[0]]["name"]}（{m[1]:,}，{take}）'
        text+=f' {c["slots"][index]["label"]}，逐餐做{quote(online[index])}，对照做{quote(offline[index])}。'
        if offline[index]:
            selected=rs[offline[index][0]]
            stock=dict(c['stock'])
            for i in range(index+1):
                for k,q in c['slots'][i]['arrivals'].items():
                    stock[k]=stock.get(k,0)+q
                if i<index and online[i]:
                    for k,q in online[i][2].items():
                        stock[k]-=q
            for k,q in selected['main'].items():
                avail=max(0,stock.get(k,0)-c['reserved'].get(k,0))
                if avail>=q:
                    continue
                earlier=[(j,m[2][k]) for j,m in enumerate(online[:index]) if m and m[2].get(k)]
                text+=f' 当餐逐餐库存可用{ingredients[k]["name"]} {avail} 个，这道菜需 {q} 个。'
                if earlier:
                    j,v=earlier[-1]
                    text+=f'此前在 {c["slots"][j]["label"]} 的{rs[online[j][0]]["name"]}中用了 {v} 个。'
                break
    return text


def reuse_certificate(previous,current,cert):
    """A different online policy can reuse the offline optimum, not its old ratio."""
    if {k:v for k,v in previous.items() if k!='online'}!={k:v for k,v in current.items() if k!='online'}:
        raise ValueError(f"Case {current['id']} has different inputs or cooking rules")
    if current['online']['balanced']==previous['online']['balanced']:
        return cert
    old_result=evaluate(previous,cert,'balanced')
    cert=dict(cert)
    cert.pop('relative',None)
    cert.pop('rawRelative',None)
    old=oracle.audit(previous,previous['online']['balanced']['trace'])
    new=oracle.audit(current,current['online']['balanced']['trace'])
    # Across the certified ranges of both normalizers, the ratio of the two
    # online growth scores is monotone in the ratio of their weights.
    changes=[]
    for p in map(F,(cert['practiceNorm']['low'],cert['practiceNorm']['high'])):
        for t in map(F,(cert['targetNorm']['low'],cert['targetNorm']['high'])):
            denominator=old[1]*t+old[2]*p
            if not denominator or not p or not t:return cert
            changes.append((new[1]*t+new[2]*p)/denominator)
    if old_result['score_high'] is not None:
        cert['relative']=[str(min(changes)*old_result['score_low']),str(max(changes)*old_result['score_high'])]
        cert['rawRelative']=True
    return cert


def render(inputfile,folder,out,reference_replay=None,holdout=False):
    oracle.check_inputs(reference_replay or inputfile,folder)
    cases=json.loads(Path(inputfile).read_text(encoding='utf8'))
    prior=json.loads(Path(reference_replay).read_text(encoding='utf8')) if reference_replay else []
    if reference_replay and len(prior)!=len(cases):raise ValueError('Different fixture counts')
    labels={'energy':'能量优先','even':'均衡练级','target':'定向练级','balanced':'综合规划'}
    assert len(cases)==10
    reports=[];status=Counter();exact=0;log=[];rechecks=[];previous_gaps=[]
    for index,c in enumerate(cases):
        baseline=json.loads((Path(folder)/f'{c["id"]:02}-intervals.json').read_text(encoding='utf8'))
        cert=reuse_certificate(prior[index],c,baseline) if prior else baseline
        for mode in labels:
            r=evaluate(c,cert,mode);reports.append((c,cert,mode,r))
            status[r['passed']]+=1;exact+=r['low']==r['high']
            if prior:
                old=evaluate(prior[index],baseline,mode)
                if old['passed']!='通过':
                    rechecks.append([c['name'],labels[mode],between(old['score_low'],old['score_high'],4),
                                    between(r['score_low'],r['score_high'],4),r['passed']])
                    previous_gaps.append(f"- **{c['name']} · {labels[mode]}**　上轮回放中，"+diagnostic(prior[index],baseline,mode))
        records={}
        for name in ('energy','even','target','practice95','target95','balanced'):
            filename=Path(folder)/f"{c['id']:02}-{name}.json"
            if filename.exists():
                data=json.loads(filename.read_text(encoding='utf8'))
                records[name]={k:data.get(k) for k in ('status','value','bound','floor','norms')}
        log.append(dict(case=c['name'],slots=[{'time':s['time'],'capacity':s['capacity'],'arrivals':s['arrivals']} for s in c['slots']],
                        initial=c['stock'],reserved=c['reserved'],levelMode=c['levelMode'],target=c['target'],
                        recipes={r['id']:{'name':r['name'],'level':r['initialLevel'],'history':r['history']} for r in c['recipes'] if r['main']},
                        online={k:v['trace'] for k,v in c['online'].items()},certificate=cert,solver=records))
    summary=f'固定 10 组、40 项。全局最优已证明 {exact} 项，严格超过 0.8 的有 {status["通过"]} 项，确定未通过 {status["未通过"]} 项，门槛结论待定 {status["待定"]} 项。'
    lines=['# 食材规划 · '+('独立样本复验' if holdout else '全局最优对照'),'',summary,'']
    if holdout:
        verdicts=[]
        table=['|策略|通过组数|未通过组数|待定组数|策略验收|','|---|---:|---:|---:|---|']
        for mode,label in labels.items():
            counts=Counter(r['passed'] for _,_,m,r in reports if m==mode)
            verdict='通过' if counts['通过']>=8 else ('未通过' if counts['未通过']>2 else '待定')
            verdicts.append(verdict)
            table.append(f'|{label}|{counts["通过"]}|{counts["未通过"]}|{counts["待定"]}|{verdict}|')
        verdict='通过' if all(v=='通过' for v in verdicts) else ('未通过' if '未通过' in verdicts else '待定')
        lines+=[f'**算法验收{verdict}。** 每种策略独立计数，至少 8 组得分严格超过 0.8 即通过。四种策略均须达标。','',*table,'','## 逐组得分','']
    lines+=['|组别|策略|全局最优或证明区间|逐餐实际|比例得分|验收|95% 能量线|','|---|---|---:|---:|---:|---|---|']
    for c,cert,mode,r in reports:
        label=next(dish['name'] for dish in c['recipes'] if dish['id']==c['target']) if holdout else c['name']
        lines.append('|'+ '|'.join([str(c['id'])+' '+label,labels[mode],between(r['low'],r['high'],4),r['actual'],between(r['score_low'],r['score_high'],4),r['passed'],r['gate'] or '—'])+'|')
    if rechecks:
        lines+=['','## 上轮未过线项目复测','','|组别|策略|上轮得分|本轮得分|验收|','|---|---|---:|---:|---|']
        lines+=['|'+'|'.join(row)+'|' for row in rechecks]
        lines+=['',*previous_gaps]
    if status['通过']<len(reports):
        lines+=['','## 差距定位','']
    for c,cert,mode,r in reports:
        if r['passed']=='通过':
            continue
        lines+=['- **第 '+str(c['id'])+' 组 · '+labels[mode]+' · '+r['passed']+'**　'+diagnostic(c,cert,mode)]
    fixture='meal-holdout' if holdout else 'meal-cases'
    run_args=cases[0]['levelMode']+(' holdout' if holdout else '')
    out=Path(out)
    witness_file='meal-holdout-witnesses.json' if holdout else 'meal-global-witnesses.json'
    lines+=['','## 读表与复现','',
      f'- [十组固定输入](../bench/{fixture}.mjs)包含队伍、库存、菜谱和等级。各组从指定日期一直回放到周日末餐，覆盖 6 至 21 餐。每组对预计产出施加固定的 ±26% 逐餐波动，并跨餐累计取整。同组四种策略及离线求解共用同一批模拟收取。逐餐推荐只看到已经收取的数量，离线求解可以预见后续收取。全程按普通成功计算，当餐能量按游戏目录整数结算。',
      '- 能量优先的单位为普通总能量，定向练级的单位为目标累计经验，均衡练级逐餐累加（70 − 当餐等级）÷（1 + 本周此前制作次数）。每种策略只和自己的目标比。每天至多三餐，有可用食材即做一餐。硬预留、到货先后、锅容量以及追加食材不得凑成另一道菜，双方使用相同约束。',
      '- 本轮菜谱等级'+('从所录等级的 0 经验起步。每次确认烹饪后，按该菜普通能量累计经验并更新后续餐次的等级。' if cases[0]['levelMode']=='dynamic' else '固定为各组原录入等级。'),
      '- 四种策略统一按「逐餐实际收益 ÷ 同组同策略的理论最优收益」评分，使用未舍入的比例判断是否严格超过 0.8。',
      '- 综合策略沿用原来的参照菜单，要求达到同组最高普通能量的 95%（向上取整）。轮练分和目标经验分别除以参照菜单中各自的最大值，再相加。逐餐和理论使用同一组分母。表中单列逐餐结果是否达到能量线。能量低于这条线的方案可以腾出更多食材练级，成长值的比例可能超过 1。',
      '- 单值表示最优值已证明。区间表示可行菜单给出的下界与求解器证明的上界。分数也以区间展示，整个区间严格高于 0.8 即可判定通过。',
      '- 理论端由独立整数规划和总用料上界求解。每份候选证据再独立按餐检查库存、预留、主料、填料、能量、升级和餐位。区间案例中的菜谱差异取自已回放可行的对照菜单。',
      '- 输入回放 SHA-256 为 `'+hashlib.sha256(Path(inputfile).read_bytes()).hexdigest()+'`。复现时先运行 `node bench/oracle-replay.mjs replay.json '+run_args+'`。依次用 Python 运行 bench/meal-oracle.py、bench/oracle_target.py、bench/oracle_mip.py，各传入 `replay.json results`。运行 `node bench/oracle_menus.mjs replay.json results 18000` 为综合提供可执行的对照菜单。最后运行 `python bench/oracle_balance.py replay.json results --refine 14` 及 `python bench/oracle_report.py replay.json results docs/'+out.name+(' --holdout' if holdout else '')+'`。使用 OR-Tools 9.15.6755 与 HiGHS 1.16.1。求解时长和并行搜索可能影响待证区间。',
      f'- [逐餐到货、实际菜单、对照菜单及上下界]({witness_file})。菜谱升级阈值取自[料理经验实测表](https://wikiwiki.jp/poke_sleep/%E6%96%99%E7%90%86#recipe_level)。']
    if reference_replay:
        lines.append('- 本轮沿用此前已经求解的全局基准。每组逐项核对初始库存、等级、经验表、预留、餐次、收取量与食谱后，对新菜单重新计分。可在报告命令末尾加 `--reference-replay 原回放.json` 使用原求解目录。')
    out.write_text('\n'.join(lines)+'\n',encoding='utf8')
    out.with_name(witness_file).write_text(json.dumps(log,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf8')
    print(lines[2],flush=True)


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('input');parser.add_argument('results');parser.add_argument('output')
    parser.add_argument('--reference-replay')
    parser.add_argument('--holdout',action='store_true')
    args=parser.parse_args()
    render(args.input,args.results,args.output,args.reference_replay,args.holdout)
