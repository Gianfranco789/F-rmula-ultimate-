import json,sys
M=json.load(open('man.json')) if __import__('os').path.exists('man.json') else {}
def P(t):return [[[float(v) for v in q.split(',')] for q in seg.split()] for seg in t.split('/')]
def put(k,L='',R=''):M[k]={'L':P(L) if L else [],'R':P(R) if R else []};json.dump(M,open('man.json','w'))
