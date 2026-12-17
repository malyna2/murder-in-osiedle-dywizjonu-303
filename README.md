# Murder in Osiedle Dywizjonu 303

Браузерна (Node.js) 2D pixel-art PvP до 8 гравців у новорічному блоці на осєдлі Dywizjonu 303. Їздиш ліфтом між поверхами, лутаєш квартири, будуєш і укріплюєш базу з металобрухту, ламаєш бази суперників кувалдою. Нема бази, нема респавну.

![Поверх](art/prerenders/01_floor_corridor.png)

| | |
|---|---|
| ![Будинок](art/prerenders/02_building_cutaway.png) | ![Ліфт](art/prerenders/03_elevator_encounter.png) ![Кімната](art/prerenders/04_room_interior.png) |

![Персонажі](art/prerenders/05_characters_and_items.png)

## Документи

- [Вимоги до гри](docs/requirements.md)

## Арт

Концепт-пререндери генеруються процедурно:

```bash
pip install pillow
python tools/gen_prerenders.py
```

Результат: `art/prerenders/*.png` (концепти) і `art/sprites/*.png` (сирі спрайти 1×).

## Статус

Етап планування: вимоги та пререндери. Імплементація ще не почалась.
