import unittest
from fractions import Fraction

from ortools.sat.python import cp_model
from oracle_balance import oracle


class RankedRecipeTest(unittest.TestCase):
    def test_repeated_target_uses_only_the_food_in_each_pot(self):
        # Each meal fits ten ingredients. The first meal takes the recipe to
        # level three; adding both pots to its raw energy would exceed capacity.
        recipe=dict(id='dish', main={'apple':5}, initialLevel=2, history=0,
                    mainEnergy=[0]+[5+i for i in range(1,71)])
        mixed=dict(id='mixed',main={},initialLevel=1,history=0,mainEnergy=[0]*71)
        case=dict(target='dish',levelMode='dynamic',ingredients={'apple':{'energy':1}},
                  stock={'apple':20},reserved={},recipes=[mixed,recipe],
                  slots=[{'capacity':10,'arrivals':{}} for _ in range(2)],
                  xp=[None]+[10*i for i in range(70)])
        trace=[['dish',12,{'apple':10}],['dish',13,{'apple':10}]]
        _,practice,_=oracle.audit(case,trace)
        model=oracle.build_model(case,'practice95',25,None,practice)
        for row in model.rows:
            chosen,used=row['dish']
            model.model.add(chosen==1)
            model.model.add(used['apple']==10)
        solver=cp_model.CpSolver()
        self.assertEqual(solver.solve(model.model),cp_model.OPTIMAL)
        self.assertEqual(round(solver.objective_value)*model.unit,Fraction(203,2))


if __name__=='__main__':
    unittest.main()
