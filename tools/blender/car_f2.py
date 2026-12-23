# Monoplaza F2 genérico. Construir: tools/blender/build_cars.sh f2   ·   Vistas: blender -b -t 2 --python car_f2.py -- preview q34,side
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import car_build
car_build.main('f2')
