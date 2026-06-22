import pygame
import pygame_gui
import json
import os
import time
import asyncio

# --- Настройки проекта ---
WINDOW_SIZE = (800, 600)
FPS = 60 
SAVE_FILE = 'savegame.json'

class GameState:
    """Класс для управления состоянием игры, ресурсами и сохранениями."""
    def __init__(self):
        self.energy = 0.0
        self.click_power = 1.0
        self.auto_collect = 0.0
        
        # Уровни улучшений
        self.multiplier_lvl = 1
        self.auto_lvl = 0
        
        self.last_save_time = time.time()
        self.load_progress()

    def click(self):
        """Начисление ресурса при клике."""
        self.energy += self.click_power

    def update_auto_collect(self, dt):
        """Автосбор ресурсов."""
        self.energy += self.auto_collect * dt

    def upgrade_multiplier(self):
        """Улучшение множителя клика."""
        cost = 10 * self.multiplier_lvl
        if self.energy >= cost:
            self.energy -= cost
            self.multiplier_lvl += 1
            self.click_power = self.multiplier_lvl * 1.5
            self.save_progress()
            return True
        return False

    def upgrade_auto(self):
        """Улучшение модуля автосбора."""
        cost = 25 * (self.auto_lvl + 1)
        if self.energy >= cost:
            self.energy -= cost
            self.auto_lvl += 1
            self.auto_collect = self.auto_lvl * 2.0
            self.save_progress()
            return True
        return False

    def save_progress(self):
        """Сохранение прогресса в JSON."""
        data = {
            'energy': self.energy,
            'multiplier_lvl': self.multiplier_lvl,
            'auto_lvl': self.auto_lvl,
            'click_power': self.click_power,
            'auto_collect': self.auto_collect
        }
        try:
            with open(SAVE_FILE, 'w', encoding='utf-8') as f:
                json.dump(data, f)
            self.last_save_time = time.time()
            print("Прогресс сохранен.")
        except Exception as e:
            print(f"Ошибка сохранения: {e}")

    def load_progress(self):
        """Загрузка с валидацией JSON."""
        if os.path.exists(SAVE_FILE):
            try:
                with open(SAVE_FILE, 'r', encoding='utf-8') as f:
                    data = json.load(f)
                    self.energy = float(data.get('energy', 0.0))
                    self.multiplier_lvl = int(data.get('multiplier_lvl', 1))
                    self.auto_lvl = int(data.get('auto_lvl', 0))
                    self.click_power = float(data.get('click_power', 1.0))
                    self.auto_collect = float(data.get('auto_collect', 0.0))
                print("Прогресс успешно загружен.")
            except Exception as e:
                print(f"Ошибка валидации/загрузки сейва: {e}")

async def main():
    """Главный цикл адаптирован под pygbag (WASM)."""
    pygame.init()
    
    pygame.display.set_caption('Энергостанция: Космический кликер')
    window_surface = pygame.display.set_mode(WINDOW_SIZE)
    background = pygame.Surface(WINDOW_SIZE)
    background.fill(pygame.Color('#0B0C10')) # Космический темный фон

    # Инициализация менеджера UI
    manager = pygame_gui.UIManager(WINDOW_SIZE)

    game_state = GameState()

    # --- Создание UI элементов ---
    
    # HUD: Отображение энергии
    energy_label = pygame_gui.elements.UILabel(
        relative_rect=pygame.Rect((200, 50), (400, 50)),
        text=f"Энергия: {int(game_state.energy)}",
        manager=manager
    )

    # Кнопка "Ядро" (Основной клик)
    core_button = pygame_gui.elements.UIButton(
        relative_rect=pygame.Rect((300, 150), (200, 200)),
        text='КЛИК (ЯДРО)',
        manager=manager
    )

    # Кнопки улучшений
    btn_upgrade_mult = pygame_gui.elements.UIButton(
        relative_rect=pygame.Rect((50, 450), (300, 60)),
        text=f'Улучшить клик (Ур.{game_state.multiplier_lvl}) - {10 * game_state.multiplier_lvl} Энергии',
        manager=manager
    )

    btn_upgrade_auto = pygame_gui.elements.UIButton(
        relative_rect=pygame.Rect((450, 450), (300, 60)),
        text=f'Автосбор (Ур.{game_state.auto_lvl}) - {25 * (game_state.auto_lvl + 1)} Энергии',
        manager=manager
    )

    clock = pygame.time.Clock()
    is_running = True

    # --- Основной цикл (Core Loop) ---
    while is_running:
        time_delta = clock.tick(FPS) / 1000.0

        # Обновление автосбора
        game_state.update_auto_collect(time_delta)

        # Автосохранение каждые 30 секунд
        if time.time() - game_state.last_save_time >= 30:
            game_state.save_progress()

        for event in pygame.event.get():
            if event.type == pygame.QUIT:
                game_state.save_progress() # Автосохранение при выходе
                is_running = False

            # Обработка событий UI
            if event.type == pygame_gui.UI_BUTTON_PRESSED:
                if event.ui_element == core_button:
                    game_state.click()
                
                elif event.ui_element == btn_upgrade_mult:
                    if game_state.upgrade_multiplier():
                        btn_upgrade_mult.set_text(f'Улучшить клик (Ур.{game_state.multiplier_lvl}) - {10 * game_state.multiplier_lvl} Энергии')
                
                elif event.ui_element == btn_upgrade_auto:
                    if game_state.upgrade_auto():
                        btn_upgrade_auto.set_text(f'Автосбор (Ур.{game_state.auto_lvl}) - {25 * (game_state.auto_lvl + 1)} Энергии')

            manager.process_events(event)

        # Обновление текста HUD
        energy_label.set_text(f"Энергия: {int(game_state.energy)} | В сек: {game_state.auto_collect:.1f}")

        # Рендеринг
        manager.update(time_delta)
        window_surface.blit(background, (0, 0))
        manager.draw_ui(window_surface)

        pygame.display.update()
        
        # Обязательная строка для работы в браузере через pygbag (WASM)
        await asyncio.sleep(0)

if __name__ == "__main__":
    asyncio.run(main())