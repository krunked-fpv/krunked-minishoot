import type {
  ArtPackMode,
  DifficultyId,
  GameOptions,
  InputDeviceKind,
  MenuNavAction,
  ModuleId,
  SaveRootData,
  SceneId,
  ShopItemDef,
  SimEvent,
  SimState,
  SpendableStatId,
  Vec2,
  WorldSceneDef,
} from '../contracts';
import { DialogOverlay } from './DialogOverlay';
import { HudOverlay, type HudRenderMetrics } from './HudOverlay';
import { InventoryScreen } from './InventoryScreen';
import { MapOverlay } from './MapOverlay';
import { OptionsScreen } from './OptionsScreen';
import { PauseOverlay } from './PauseOverlay';
import { ShopOverlay } from './ShopOverlay';
import { TitleScreen, type CustomPackUiStatus } from './TitleScreen';

export interface UiCallbacks {
  // Title & Save Slots
  onStartNewGame(slotIndex: number, difficulty: DifficultyId): void;
  onContinueGame(slotIndex: number): void;
  onDeleteSlot(slotIndex: number): void;

  // Custom Art Pack
  onLoadCustomPack(): void;
  onToggleArtPackMode(mode: ArtPackMode): void;

  // Options & Accessibility
  onUpdateOptions(patch: Partial<GameOptions>): void;
  onChangeDifficulty?(difficulty: DifficultyId): void;
  onRebindListeningChange?(listening: boolean): void;

  // Inventory & Stats
  onUpgradeStat(stat: SpendableStatId): void;
  onDowngradeStat(stat: SpendableStatId): void;
  onToggleModule(moduleId: ModuleId): void;
  onCloseInventory(): void;

  // Shop & Dialog
  onBuyShopItem(itemId: string): void;
  onCloseShop(): void;
  onAdvanceDialog(): void;
  onCloseDialog(): void;

  // Pause / Navigation / Victory / Game Over / Map / Arena
  onResume(): void;
  onOpenInventory(): void;
  onOpenMap(): void;
  onSaveGame(): void;
  onReturnToTitle(): void;
  onRespawn(): void;
  onContinueAfterVictory(): void;
  onOpenCredits(): void;
  onTeleportToCheckpoint?(checkpointId: string, sceneId?: SceneId, pos?: Vec2): void;
  onStartArenaStage?(stageIndex: number): void;
}

export interface UiRenderContext {
  readonly state: SimState;
  readonly saveRoot: SaveRootData;
  readonly options: GameOptions;
  readonly activeDevice: InputDeviceKind;
  readonly customPack: CustomPackUiStatus;
  readonly scene?: WorldSceneDef | null;
  readonly shopItems?: readonly ShopItemDef[];
  readonly merchantTitle?: string;
  readonly metrics?: HudRenderMetrics | null;
  readonly interactPrompt?: string | null;
}

const UI_STYLE_ID = 'km-storybook-ui-styles';

const STORYBOOK_UI_CSS = `
.km-ui-root {
  position: fixed;
  inset: 0;
  z-index: 20;
  pointer-events: none;
  font-family: 'Trebuchet MS', 'Segoe UI', system-ui, -apple-system, sans-serif;
  color: #f8ecd9;
  user-select: none;
  -webkit-user-select: none;
}

/* ==================== COLORBLIND & HIGH-CONTRAST OVERRIDES ==================== */
.km-ui-root[data-colorblind]:not([data-colorblind="none"]) .km-modal-panel,
.km-ui-root[data-colorblind]:not([data-colorblind="none"]) .km-btn,
.km-ui-root[data-colorblind]:not([data-colorblind="none"]) .km-hud-energy-wrap,
.km-ui-root[data-colorblind]:not([data-colorblind="none"]) .km-hud-boss-track,
.km-ui-root[data-colorblind]:not([data-colorblind="none"]) .km-hud-currency-pill,
.km-ui-root[data-colorblind]:not([data-colorblind="none"]) .km-hud-race-pill,
.km-ui-root[data-colorblind]:not([data-colorblind="none"]) .km-hud-arena-pill {
  border-color: #0e0302;
  border-width: 3px;
}

.km-ui-root[data-colorblind]:not([data-colorblind="none"]) .km-focused {
  outline: 4px solid #ffea3d !important;
  outline-offset: 2px;
  box-shadow: 0 0 0 7px #0e0302 !important;
}

.km-ui-root[data-colorblind]:not([data-colorblind="none"]) .km-hud-boss-notch {
  width: 3px;
  background: #ffffff;
  box-shadow: 0 0 0 1px #0e0302;
}

.km-ui-root[data-colorblind]:not([data-colorblind="none"]) .km-hud-energy-wrap[data-lockout="true"] .km-hud-energy-fill {
  background: repeating-linear-gradient(
    -45deg,
    #ffe652 0px,
    #ffe652 8px,
    #451452 8px,
    #451452 16px
  );
}

/* Protanopia & Deuteranopia (Red-Green safe: Amber/Gold + Royal Blue/Cyan + Magenta) */
.km-ui-root[data-colorblind="protanopia"] .km-heart-svg path[fill="#ef4757"],
.km-ui-root[data-colorblind="protanopia"] .km-heart-svg g[fill="#ef4757"],
.km-ui-root[data-colorblind="deuteranopia"] .km-heart-svg path[fill="#ef4757"],
.km-ui-root[data-colorblind="deuteranopia"] .km-heart-svg g[fill="#ef4757"] {
  fill: #ff9c1a;
}

.km-ui-root[data-colorblind="protanopia"] .km-hud-boss-fill,
.km-ui-root[data-colorblind="deuteranopia"] .km-hud-boss-fill {
  background: linear-gradient(90deg, #5d1a9c 0%, #c83cb9 55%, #ffc233 100%);
}

.km-ui-root[data-colorblind="protanopia"] .km-hud-energy-fill,
.km-ui-root[data-colorblind="deuteranopia"] .km-hud-energy-fill {
  background: linear-gradient(180deg, #b8f5ff 0%, #00a8e8 55%, #005b99 100%);
}

.km-ui-root[data-colorblind="protanopia"] .km-btn-teal,
.km-ui-root[data-colorblind="deuteranopia"] .km-btn-teal,
.km-ui-root[data-colorblind="protanopia"] .km-stat-pip.km-pip-filled,
.km-ui-root[data-colorblind="deuteranopia"] .km-stat-pip.km-pip-filled,
.km-ui-root[data-colorblind="protanopia"] .km-module-card[data-equipped="true"] .km-module-badge,
.km-ui-root[data-colorblind="deuteranopia"] .km-module-card[data-equipped="true"] .km-module-badge {
  background: linear-gradient(180deg, #2d9cff 0%, #0c5ec2 100%);
  color: #ffffff;
}

.km-ui-root[data-colorblind="protanopia"] .km-module-card[data-equipped="true"],
.km-ui-root[data-colorblind="deuteranopia"] .km-module-card[data-equipped="true"],
.km-ui-root[data-colorblind="protanopia"] .km-trophy-card[data-unlocked="true"],
.km-ui-root[data-colorblind="deuteranopia"] .km-trophy-card[data-unlocked="true"] {
  background: linear-gradient(180deg, #e2f1ff 0%, #bddcff 100%);
  border-color: #0c4899;
}

.km-ui-root[data-colorblind="protanopia"] .km-btn-danger,
.km-ui-root[data-colorblind="deuteranopia"] .km-btn-danger {
  background: linear-gradient(180deg, #b53498 0%, #7a1464 100%);
  color: #ffffff;
}

/* Tritanopia (Blue-Yellow safe: Vivid Crimson + Aqua-Mint + Warm Cream) */
.km-ui-root[data-colorblind="tritanopia"] .km-heart-svg path[fill="#ef4757"],
.km-ui-root[data-colorblind="tritanopia"] .km-heart-svg g[fill="#ef4757"] {
  fill: #e61e43;
}

.km-ui-root[data-colorblind="tritanopia"] .km-hud-energy-fill {
  background: linear-gradient(180deg, #98fff0 0%, #00c4a7 55%, #007060 100%);
}

.km-ui-root[data-colorblind="tritanopia"] .km-hud-boss-fill {
  background: linear-gradient(90deg, #9c0f30 0%, #e63956 58%, #ff8fa3 100%);
}

/* High Contrast Mode */
.km-ui-root[data-colorblind="high_contrast"] {
  filter: contrast(1.14);
}

.km-ui-root[data-colorblind="high_contrast"] .km-modal-panel {
  background: #fffdf7;
  color: #0e0302;
  border: 3.5px solid #0e0302;
  box-shadow: 0 8px 0 #0e0302, 0 22px 52px rgba(0, 0, 0, 0.82);
}

.km-ui-root[data-colorblind="high_contrast"] .km-hud-hearts {
  filter: drop-shadow(0 0 3px #ffffff) drop-shadow(0 2px 0 #0e0302);
}

.km-ui-root[data-colorblind="high_contrast"] .km-heart-svg path[fill="#ef4757"],
.km-ui-root[data-colorblind="high_contrast"] .km-heart-svg g[fill="#ef4757"] {
  fill: #ff2647;
}

.km-ui-root[data-colorblind="high_contrast"] .km-hud-energy-fill {
  background: linear-gradient(180deg, #bfffff 0%, #00e5ff 55%, #008ca8 100%);
}

.km-ui-root[data-colorblind="high_contrast"] .km-hud-boss-fill {
  background: linear-gradient(90deg, #d90429 0%, #ff3b30 60%, #ffea00 100%);
}

.km-ui-root[data-colorblind="high_contrast"] .km-hud-currency-pill,
.km-ui-root[data-colorblind="high_contrast"] .km-hud-race-pill,
.km-ui-root[data-colorblind="high_contrast"] .km-hud-arena-pill,
.km-ui-root[data-colorblind="high_contrast"] .km-hud-minimap,
.km-ui-root[data-colorblind="high_contrast"] .km-hud-fps-pill {
  background: rgba(12, 4, 3, 0.96);
  color: #ffffff;
}

.km-ui-root[data-colorblind="high_contrast"] .km-pill-tag {
  background: #ffffff;
  color: #0e0302;
  border: 2px solid #0e0302;
}

.km-ui-root[data-colorblind="high_contrast"] .km-pill-gold {
  background: #ffea3d;
  color: #0e0302;
}

.km-glyph {
  display: inline-block;
  vertical-align: middle;
  flex-shrink: 0;
}

/* ==================== HUD ==================== */
.km-hud-root {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.km-hud-top-left {
  position: absolute;
  top: max(14px, env(safe-area-inset-top, 14px));
  left: max(16px, env(safe-area-inset-left, 16px));
  display: flex;
  flex-direction: column;
  gap: 7px;
  max-width: min(360px, 52vw);
}

.km-hud-hearts {
  display: flex;
  flex-wrap: wrap;
  gap: 3px;
  align-items: center;
  filter: drop-shadow(0 2px 0 #270804);
}

.km-hud-hearts[data-rage="true"] {
  animation: km-rage-pulse 0.8s ease-in-out infinite;
}

@keyframes km-rage-pulse {
  0%, 100% { filter: drop-shadow(0 0 6px rgba(255, 86, 72, 0.85)); }
  50% { filter: drop-shadow(0 0 13px rgba(255, 190, 85, 0.95)); }
}

.km-hud-energy-wrap {
  position: relative;
  width: clamp(160px, 20vw, 240px);
  height: 15px;
  border-radius: 999px;
  background: rgba(24, 12, 10, 0.86);
  border: 2.5px solid #270804;
  box-shadow: 0 3px 0 rgba(39, 8, 4, 0.82), inset 0 2px 4px rgba(0, 0, 0, 0.45);
  overflow: hidden;
}

.km-hud-energy-fill {
  height: 100%;
  width: 100%;
  background: linear-gradient(180deg, #86f6ff 0%, #27cfe6 55%, #1090a0 100%);
  box-shadow: 0 0 10px rgba(92, 216, 241, 0.72);
  transition: width 45ms linear;
}

.km-hud-energy-wrap[data-lockout="true"] .km-hud-energy-fill {
  background: linear-gradient(180deg, #ffbe78 0%, #e85545 100%);
  animation: km-lockout-flash 0.45s ease-in-out infinite;
}

.km-hud-energy-wrap[data-infinite="true"] .km-hud-energy-fill {
  background: linear-gradient(180deg, #fff0a8 0%, #30d8b6 60%, #10a090 100%);
}

@keyframes km-lockout-flash {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.45; }
}

.km-hud-energy-ticks {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.km-hud-energy-tick {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 1.5px;
  background: rgba(39, 8, 4, 0.52);
}

.km-hud-energy-threshold {
  position: absolute;
  top: -1px;
  bottom: -1px;
  width: 2.5px;
  background: #fff4c8;
  box-shadow: 0 0 4px #270804;
}

.km-hud-xp-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.km-hud-level-pill {
  font-size: 12px;
  font-weight: 900;
  letter-spacing: 0.04em;
  color: #270804;
  background: linear-gradient(180deg, #fff4d2 0%, #f0d08a 100%);
  border: 2px solid #270804;
  border-radius: 999px;
  padding: 2px 8px;
  box-shadow: 0 2px 0 #270804;
  font-variant-numeric: tabular-nums;
}

.km-hud-xp-track {
  width: clamp(92px, 11vw, 134px);
  height: 9px;
  border-radius: 999px;
  background: rgba(24, 12, 10, 0.82);
  border: 2px solid #270804;
  overflow: hidden;
}

.km-hud-xp-fill {
  height: 100%;
  width: 0%;
  background: linear-gradient(90deg, #f0b23c, #ffe37d);
  transition: width 120ms ease-out;
}

.km-hud-sp-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 9px;
  border-radius: 999px;
  background: linear-gradient(180deg, #ffe588 0%, #f0a83c 100%);
  color: #270804;
  font-size: 12px;
  font-weight: 900;
  border: 2px solid #270804;
  box-shadow: 0 2px 0 #270804, 0 0 12px rgba(255, 210, 90, 0.65);
  animation: km-sp-glow 1.3s ease-in-out infinite;
}

@keyframes km-sp-glow {
  0%, 100% { transform: scale(1); }
  50% { transform: scale(1.04); }
}

/* Golden Circular Teleport ("Village Star") 3.0s Hold Progress Ring */
.km-hud-teleport-ring-wrap {
  position: absolute;
  left: 50%;
  top: 61%;
  transform: translate(-50%, -50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  pointer-events: none;
  z-index: 22;
}

.km-hud-teleport-ring-box {
  position: relative;
  width: 78px;
  height: 78px;
  display: flex;
  align-items: center;
  justify-content: center;
  filter: drop-shadow(0 0 14px rgba(255, 212, 82, 0.72)) drop-shadow(0 3px 0 #270804);
}

.km-hud-teleport-svg {
  display: block;
}

.km-hud-teleport-pct {
  position: absolute;
  bottom: -6px;
  left: 50%;
  transform: translateX(-50%);
  padding: 1px 7px;
  border-radius: 999px;
  background: #270804;
  color: #ffe580;
  border: 1.5px solid #ffd452;
  font-size: 10px;
  font-weight: 900;
  font-variant-numeric: tabular-nums;
}

.km-hud-teleport-label {
  padding: 3px 12px;
  border-radius: 999px;
  background: linear-gradient(180deg, #fff4cf 0%, #f0cd7e 100%);
  color: #270804;
  border: 2px solid #270804;
  box-shadow: 0 2px 0 #270804;
  font-size: 12px;
  font-weight: 900;
  letter-spacing: 0.03em;
  white-space: nowrap;
}

.km-hud-top-center {
  position: absolute;
  top: max(14px, env(safe-area-inset-top, 14px));
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  width: min(480px, 44vw);
}

.km-hud-boss-bar {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.km-hud-boss-name {
  text-align: center;
  font-size: 14px;
  font-weight: 900;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #fff2d6;
  text-shadow: 0 2px 0 #270804, 0 0 10px rgba(217, 56, 74, 0.6);
}

.km-hud-boss-track {
  position: relative;
  width: 100%;
  height: 16px;
  border-radius: 999px;
  background: rgba(24, 9, 10, 0.9);
  border: 2.5px solid #270804;
  box-shadow: 0 3px 0 #270804, 0 6px 16px rgba(20, 8, 6, 0.55);
  overflow: hidden;
}

.km-hud-boss-fill {
  height: 100%;
  background: linear-gradient(90deg, #b8293d 0%, #ef4b5b 60%, #ff9d5c 100%);
  transition: width 70ms linear;
}

.km-hud-boss-bar[data-invuln="true"] .km-hud-boss-fill {
  background: linear-gradient(90deg, #d8d4e8 0%, #fff6da 100%);
}

.km-hud-boss-notches {
  position: absolute;
  inset: 0;
}

.km-hud-boss-notch {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 2px;
  background: rgba(39, 8, 4, 0.85);
}

.km-hud-race-pill,
.km-hud-arena-pill {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  padding: 5px 14px;
  border-radius: 999px;
  background: rgba(28, 12, 9, 0.88);
  border: 2.5px solid #270804;
  box-shadow: 0 3px 0 #270804;
  font-size: 13px;
  font-weight: 900;
  font-variant-numeric: tabular-nums;
}

.km-hud-race-pill[data-urgent="true"] {
  background: rgba(152, 28, 34, 0.92);
  color: #fff3d6;
  animation: km-rage-pulse 0.6s ease-in-out infinite;
}

.km-hud-race-pips {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding-left: 4px;
  border-left: 1.5px solid rgba(250, 242, 225, 0.25);
}

.km-race-pip {
  width: 8px;
  height: 11px;
  border-radius: 3px;
  background: rgba(250, 242, 225, 0.18);
  border: 1.5px solid #270804;
  transition: background 120ms ease, transform 120ms ease;
}

.km-race-pip[data-lit="true"] {
  background: linear-gradient(180deg, #ffe885 0%, #f59c2f 100%);
  box-shadow: 0 0 7px rgba(255, 206, 84, 0.75);
  animation: km-race-pip-pulse 0.68s ease-in-out infinite;
}

.km-race-pip[data-lit="true"][data-step="4"],
.km-race-pip[data-lit="true"][data-step="5"] {
  background: linear-gradient(180deg, #a8fff4 0%, #27d6c4 100%);
  box-shadow: 0 0 9px rgba(72, 236, 220, 0.85);
}

@keyframes km-race-pip-pulse {
  0%, 100% { transform: scaleY(0.88); }
  50% { transform: scaleY(1.16); }
}

.km-hud-arena-boss-pip {
  display: inline-block;
  margin-left: 4px;
  padding: 1px 6px;
  border-radius: 999px;
  background: #d13044;
  color: #fff5df;
  font-size: 10px;
  font-weight: 900;
  vertical-align: middle;
}

.km-hud-arena-hitless {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: #ffd25a;
}

.km-hud-arena-pill[data-hitless="false"] .km-hud-arena-hitless {
  color: #d68d85;
  text-decoration: line-through;
}

.km-hud-top-right {
  position: absolute;
  top: max(14px, env(safe-area-inset-top, 14px));
  right: max(16px, env(safe-area-inset-right, 16px));
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
}

.km-hud-currencies {
  display: flex;
  align-items: center;
  gap: 7px;
}

.km-hud-keys-wrap {
  display: flex;
  gap: 6px;
}

.km-hud-currency-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 10px;
  border-radius: 999px;
  background: rgba(28, 13, 10, 0.86);
  border: 2px solid #270804;
  box-shadow: 0 2px 0 #270804;
  font-size: 13px;
  font-weight: 900;
  color: #fff4dc;
  font-variant-numeric: tabular-nums;
}

.km-hud-minimap {
  background: rgba(24, 11, 9, 0.88);
  border: 2.5px solid #270804;
  border-radius: 12px;
  padding: 4px;
  box-shadow: 0 4px 0 #270804, 0 8px 18px rgba(16, 6, 4, 0.45);
}

.km-hud-minimap-title {
  font-size: 9.5px;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #f0e0b0;
  padding: 2px 4px 4px;
  max-width: 196px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.km-hud-minimap-canvas {
  display: block;
  border-radius: 7px;
  border: 1.5px solid rgba(245, 235, 214, 0.16);
}

.km-hud-fps-pill {
  display: inline-flex;
  align-items: center;
  padding: 3px 9px;
  border-radius: 999px;
  background: rgba(24, 11, 9, 0.84);
  border: 1.8px solid #270804;
  font-size: 11px;
  font-weight: 800;
  color: #9ff0e2;
  font-variant-numeric: tabular-nums;
}

.km-hud-powers {
  position: absolute;
  left: max(16px, env(safe-area-inset-left, 16px));
  bottom: max(16px, env(safe-area-inset-bottom, 16px));
  display: flex;
  gap: 10px;
  align-items: center;
}

.km-power-medallion {
  position: relative;
  width: 56px;
  height: 56px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: transform 120ms ease, opacity 140ms ease;
}

.km-power-medallion[data-unlocked="false"] {
  opacity: 0.34;
  filter: grayscale(0.75);
}

.km-power-medallion[data-ready="true"] {
  filter: drop-shadow(0 0 8px rgba(255, 224, 130, 0.7));
}

.km-power-ring-svg {
  position: absolute;
  inset: 0;
}

.km-power-icon {
  position: relative;
  z-index: 1;
}

.km-power-idol-pip {
  position: absolute;
  top: -3px;
  right: -2px;
  font-size: 13px;
  color: #ffd859;
  text-shadow: 0 1px 0 #270804;
}

.km-power-lv {
  position: absolute;
  top: -2px;
  left: -2px;
  font-size: 9.5px;
  font-weight: 900;
  color: #270804;
  background: #f5ebd6;
  border: 1.5px solid #270804;
  border-radius: 999px;
  padding: 0 4px;
}

.km-power-glyph {
  position: absolute;
  bottom: -7px;
  left: 50%;
  transform: translateX(-50%);
}

.km-hud-bottom-center {
  position: absolute;
  bottom: max(20px, env(safe-area-inset-bottom, 20px));
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}

.km-hud-interact-prompt {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 15px;
  border-radius: 999px;
  background: linear-gradient(180deg, #faf2e1 0%, #ecd9b5 100%);
  color: #270804;
  font-size: 13px;
  font-weight: 900;
  border: 2.5px solid #270804;
  box-shadow: 0 3px 0 #270804, 0 8px 18px rgba(20, 8, 6, 0.45);
}

.km-hud-toasts {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}

.km-hud-toast {
  padding: 6px 14px;
  border-radius: 10px;
  font-size: 13px;
  font-weight: 800;
  background: rgba(31, 14, 11, 0.92);
  color: #faf2e1;
  border: 2px solid #270804;
  box-shadow: 0 3px 0 #270804;
}

.km-hud-toast[data-tone="reward"] {
  background: linear-gradient(180deg, #1b6d62 0%, #124a43 100%);
  color: #f4fff9;
}

.km-hud-toast[data-tone="warning"] {
  background: linear-gradient(180deg, #a64a22 0%, #6f2d14 100%);
}

.km-hud-toast[data-tone="boss"] {
  background: linear-gradient(180deg, #8e1e32 0%, #56101e 100%);
  color: #ffebd0;
}

/* ==================== STORYBOOK MODALS ==================== */
.km-screen-backdrop {
  position: fixed;
  inset: 0;
  z-index: 25;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: clamp(12px, 2.5vw, 28px);
  background: radial-gradient(circle at 50% 35%, rgba(44, 21, 15, 0.72) 0%, rgba(18, 7, 5, 0.88) 100%);
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
  pointer-events: auto;
}

.km-modal-panel {
  width: min(860px, 100%);
  max-height: min(92vh, 820px);
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: clamp(16px, 2.4vw, 26px);
  border-radius: 20px;
  background: linear-gradient(180deg, #faf2e1 0%, #efe0be 100%);
  color: #270804;
  border: 3px solid #270804;
  box-shadow: 0 7px 0 #270804, 0 20px 50px rgba(10, 4, 2, 0.65), inset 0 2px 0 rgba(255, 252, 242, 0.85);
}

.km-pause-panel {
  width: min(460px, 100%);
}

.km-modal-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  border-bottom: 2px solid rgba(39, 8, 4, 0.16);
  padding-bottom: 10px;
}

.km-modal-title {
  margin: 0;
  font-size: clamp(19px, 2.5vw, 26px);
  font-weight: 900;
  color: #270804;
  letter-spacing: -0.01em;
}

.km-title-crimson {
  color: #a82032;
}

.km-modal-subtitle {
  display: block;
  margin-top: 3px;
  font-size: 13px;
  font-weight: 700;
  color: #6b3d2c;
}

.km-modal-scroll-body {
  overflow-y: auto;
  padding-right: 6px;
  padding-bottom: 10px;
  flex: 1 1 auto;
  min-height: 0;
  scrollbar-width: thin;
  scrollbar-color: #b26a3e rgba(39, 8, 4, 0.14);
}

.km-modal-scroll-body::-webkit-scrollbar {
  width: 7px;
}

.km-modal-scroll-body::-webkit-scrollbar-track {
  background: rgba(39, 8, 4, 0.1);
  border-radius: 999px;
}

.km-modal-scroll-body::-webkit-scrollbar-thumb {
  background: linear-gradient(180deg, #d89448 0%, #9c542b 100%);
  border-radius: 999px;
  border: 1px solid #270804;
}

.km-modal-footer-hints {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 14px;
  padding-top: 8px;
  border-top: 2px solid rgba(39, 8, 4, 0.14);
  font-size: 12px;
  font-weight: 800;
  color: #5a3122;
}

.km-hint-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

/* ==================== BUTTONS & FOCUS ==================== */
.km-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 8px 15px;
  border-radius: 12px;
  border: 2.4px solid #270804;
  font-family: inherit;
  font-size: 13.5px;
  font-weight: 900;
  cursor: pointer;
  color: #270804;
  background: linear-gradient(180deg, #fff8e8 0%, #ead8b4 100%);
  box-shadow: 0 3px 0 #270804;
  transition: transform 70ms ease, box-shadow 70ms ease, background 100ms ease;
}

.km-btn:hover:not(:disabled) {
  transform: translateY(-1px);
  box-shadow: 0 4px 0 #270804;
}

.km-btn:active:not(:disabled) {
  transform: translateY(2px);
  box-shadow: 0 1px 0 #270804;
}

.km-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.km-btn-block {
  width: 100%;
  padding: 11px 16px;
  font-size: 15px;
}

.km-btn-primary {
  background: linear-gradient(180deg, #ffd86f 0%, #ef9c32 100%);
  color: #270804;
}

.km-btn-teal {
  background: linear-gradient(180deg, #3bd1b7 0%, #109484 100%);
  color: #fffdf7;
  text-shadow: 0 1px 0 rgba(39, 8, 4, 0.55);
}

.km-btn-gold {
  background: linear-gradient(180deg, #ffe787 0%, #f0b030 100%);
  color: #270804;
}

.km-btn-danger {
  background: linear-gradient(180deg, #ef5858 0%, #bd2634 100%);
  color: #fffaf0;
}

.km-btn-danger-ghost {
  background: linear-gradient(180deg, #fbe2dc 0%, #ecc0b6 100%);
  color: #8f1c24;
}

.km-focused {
  outline: 3.5px solid #ffbe42 !important;
  outline-offset: 2px;
  box-shadow: 0 4px 0 #270804, 0 0 0 5px rgba(255, 190, 66, 0.32) !important;
}

/* ==================== TITLE SCREEN ==================== */
.km-title-panel {
  width: min(760px, 100%);
}

.km-title-header {
  display: flex;
  align-items: center;
  gap: 16px;
}

.km-title-kicker {
  display: inline-block;
  font-size: 11px;
  font-weight: 900;
  letter-spacing: 0.14em;
  color: #108476;
  margin-bottom: 2px;
}

.km-title-heading {
  margin: 0;
  font-size: clamp(22px, 3.3vw, 34px);
  line-height: 1.08;
  font-weight: 900;
  color: #270804;
}

.km-slots-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.km-slot-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 15px;
  border-radius: 14px;
  background: rgba(255, 250, 238, 0.82);
  border: 2.4px solid #270804;
  box-shadow: 0 3px 0 rgba(39, 8, 4, 0.72);
}

.km-slot-deleting {
  background: #fdeae5;
  border-color: #a82032;
}

.km-slot-info {
  display: flex;
  flex-direction: column;
  gap: 5px;
  flex: 1 1 auto;
  min-width: 0;
}

.km-slot-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.km-slot-badge {
  font-size: 11px;
  font-weight: 900;
  padding: 2px 7px;
  border-radius: 999px;
  background: #270804;
  color: #f5ebd6;
}

.km-slot-diff-tag {
  font-size: 11px;
  font-weight: 800;
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(16, 160, 144, 0.18);
  border: 1.5px solid #108476;
  color: #0e6b60;
}

.km-slot-stats-row {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  font-size: 12.5px;
  font-weight: 800;
  color: #4f2a1d;
}

.km-inline-stat {
  display: inline-flex;
  align-items: center;
  gap: 3px;
}

.km-diff-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.km-diff-caption {
  font-size: 12px;
  font-weight: 800;
  color: #5b3222;
}

.km-diff-chips {
  display: inline-flex;
  gap: 5px;
}

.km-diff-chip {
  padding: 3px 9px;
  border-radius: 999px;
  border: 1.8px solid #270804;
  background: #f5ebd6;
  color: #270804;
  font-size: 11.5px;
  font-weight: 800;
  cursor: pointer;
}

.km-diff-chip.km-chip-active {
  background: #10a090;
  color: #fffef8;
}

.km-slot-submeta {
  font-size: 11px;
  font-weight: 700;
  color: #744937;
}

.km-slot-buttons {
  display: flex;
  gap: 8px;
  flex-shrink: 0;
}

.km-title-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
  justify-content: space-between;
}

.km-art-toggle-pill {
  border-radius: 999px;
  padding: 8px 16px;
}

.km-art-toggle-pill[data-art-mode="custom"] {
  background: linear-gradient(180deg, #ffe27a 0%, #e59926 100%);
}

.km-art-toggle-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: #10a090;
  border: 1.8px solid #270804;
}

.km-art-toggle-pill[data-art-mode="custom"] .km-art-toggle-dot {
  background: #ef4b5b;
}

.km-pack-status-line {
  text-align: center;
  font-size: 12px;
  font-weight: 800;
  color: #5d3525;
  background: rgba(39, 8, 4, 0.07);
  border-radius: 10px;
  padding: 5px 10px;
}

/* ==================== TABS, INVENTORY, OPTIONS, SHOP ==================== */
.km-tab-bar {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.km-tab-btn {
  padding: 7px 14px;
  border-radius: 10px;
  border: 2.2px solid #270804;
  background: rgba(255, 250, 238, 0.72);
  color: #4f2a1d;
  font-family: inherit;
  font-size: 13px;
  font-weight: 900;
  cursor: pointer;
}

.km-tab-btn.km-tab-active {
  background: #270804;
  color: #faf2e1;
}

.km-inv-summary-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 5px;
}

.km-pill-tag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 9px;
  border-radius: 999px;
  background: rgba(39, 8, 4, 0.09);
  border: 1.5px solid rgba(39, 8, 4, 0.35);
  font-size: 12px;
  font-weight: 800;
  color: #270804;
}

.km-pill-gold {
  background: linear-gradient(180deg, #ffe792 0%, #f5b942 100%);
  border-color: #270804;
}

.km-pill-teal {
  background: linear-gradient(180deg, #43d6bd 0%, #109484 100%);
  color: #fffef9;
  border-color: #270804;
}

.km-btn-sm {
  padding: 5px 10px;
  font-size: 12px;
  border-radius: 9px;
}

.km-stats-grid,
.km-opt-list,
.km-shop-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.km-stat-row,
.km-opt-row,
.km-shop-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 7px 12px;
  border-radius: 12px;
  background: rgba(255, 250, 238, 0.85);
  border: 2px solid #270804;
}

.km-stat-row[data-locked="true"] {
  opacity: 0.6;
}

.km-stat-name-col {
  min-width: 155px;
  display: flex;
  flex-direction: column;
}

.km-stat-value {
  font-size: 12px;
  font-weight: 800;
  color: #108476;
}

.km-stat-pips {
  display: flex;
  align-items: center;
  gap: 4px;
  flex: 1 1 auto;
}

.km-stat-pip {
  width: 14px;
  height: 11px;
  border-radius: 3px;
  border: 1.8px solid #270804;
  background: rgba(39, 8, 4, 0.12);
}

.km-stat-pip.km-pip-filled {
  background: linear-gradient(180deg, #39d6bd 0%, #109484 100%);
}

.km-stat-pip.km-pip-floor.km-pip-filled {
  background: linear-gradient(180deg, #ffd86f 0%, #ef9c32 100%);
}

.km-stat-lv-text {
  font-size: 11.5px;
  font-weight: 800;
  margin-left: 5px;
  color: #5e3525;
}

.km-cost-pill {
  display: inline-block;
  min-width: 68px;
  text-align: center;
  padding: 3px 8px;
  border-radius: 999px;
  background: rgba(240, 168, 60, 0.25);
  border: 1.5px solid #270804;
  font-size: 11.5px;
  font-weight: 900;
}

.km-cost-pill.km-cost-max {
  background: rgba(16, 160, 144, 0.22);
  color: #0e6b60;
}

.km-stat-controls {
  display: flex;
  gap: 6px;
}

.km-btn-step {
  width: 34px;
  height: 32px;
  padding: 0;
  font-size: 18px;
  line-height: 1;
}

.km-btn-step-up {
  background: linear-gradient(180deg, #ffd86f 0%, #ef9c32 100%);
}

.km-modules-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 9px;
}

.km-module-card {
  text-align: left;
  padding: 10px 12px;
  border-radius: 12px;
  border: 2.2px solid #270804;
  background: rgba(255, 250, 238, 0.84);
  color: #270804;
  cursor: pointer;
  font-family: inherit;
  box-shadow: 0 3px 0 rgba(39, 8, 4, 0.65);
}

.km-module-card[data-owned="false"] {
  opacity: 0.5;
  cursor: not-allowed;
}

.km-module-card[data-equipped="true"] {
  background: linear-gradient(180deg, #dcfaf4 0%, #b5efe4 100%);
  border-color: #0e6b60;
}

.km-module-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
  margin-bottom: 4px;
}

.km-module-badge {
  font-size: 10px;
  font-weight: 900;
  padding: 2px 6px;
  border-radius: 999px;
  background: #270804;
  color: #faf2e1;
}

.km-module-card[data-equipped="true"] .km-module-badge {
  background: #108476;
}

.km-module-desc {
  margin: 0;
  font-size: 12px;
  line-height: 1.35;
  color: #542d1f;
}

.km-gear-sections {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.km-gear-section h3 {
  margin: 0 0 8px;
  font-size: 14px;
  font-weight: 900;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: #5b3121;
}

.km-vitals-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.km-gear-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
  gap: 8px;
}

.km-gear-card {
  display: flex;
  gap: 10px;
  padding: 9px 11px;
  border-radius: 12px;
  background: rgba(255, 250, 238, 0.85);
  border: 2px solid #270804;
}

.km-gear-card[data-unlocked="false"] {
  opacity: 0.5;
}

.km-gear-card p {
  margin: 3px 0 0;
  font-size: 11.5px;
  color: #5b3121;
}

.km-gear-state {
  font-size: 11px;
  font-weight: 900;
  color: #108476;
}

.km-opt-label {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.km-opt-label span {
  font-size: 11.5px;
  font-weight: 700;
  color: #6b3f2e;
}

.km-opt-slider-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
}

.km-slider {
  width: 135px;
  accent-color: #10a090;
  cursor: pointer;
}

.km-slider-val {
  min-width: 44px;
  text-align: right;
  font-size: 12.5px;
  font-weight: 900;
  font-variant-numeric: tabular-nums;
}

.km-opt-val-btn,
.km-bind-btn {
  min-width: 145px;
}

.km-opt-toggle-btn {
  min-width: 82px;
}

/* ==================== SHOP ==================== */
.km-shop-item-info p {
  margin: 3px 0 0;
  font-size: 12px;
  color: #5b3121;
}

.km-shop-item-price {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}

.km-price-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-weight: 900;
  font-size: 14px;
}

.km-empty-notice {
  padding: 24px;
  text-align: center;
  font-weight: 800;
  color: #6b3f2e;
}

/* ==================== DIALOG ==================== */
.km-dialog-backdrop {
  position: fixed;
  inset: 0;
  z-index: 28;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  padding: clamp(14px, 3vw, 34px);
  pointer-events: auto;
}

.km-dialog-box {
  width: min(680px, 100%);
  padding: 16px 22px;
  cursor: pointer;
}

.km-dialog-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.km-dialog-speaker {
  display: inline-block;
  padding: 3px 12px;
  border-radius: 999px;
  background: #270804;
  color: #ffd86f;
  font-size: 13px;
  font-weight: 900;
  letter-spacing: 0.04em;
}

.km-dialog-dots {
  display: flex;
  gap: 5px;
}

.km-dialog-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: rgba(39, 8, 4, 0.22);
  border: 1.5px solid #270804;
}

.km-dialog-dot.km-dot-active {
  background: #10a090;
}

.km-dialog-text {
  margin: 6px 0 4px;
  min-height: 46px;
  font-size: 16px;
  line-height: 1.48;
  font-weight: 700;
  color: #270804;
}

.km-dialog-footer {
  display: flex;
  justify-content: flex-end;
}

.km-dialog-prompt {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  font-weight: 900;
  color: #108476;
}

/* ==================== PAUSE, VICTORY, MAP, ARENA ==================== */
.km-pause-header {
  text-align: center;
}

.km-center-crest {
  display: flex;
  justify-content: center;
  margin-bottom: 6px;
}

.km-pause-buttons {
  display: flex;
  flex-direction: column;
  gap: 9px;
}

.km-victory-stats {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 8px;
}

.km-summary-tile {
  padding: 8px 12px;
  border-radius: 11px;
  background: rgba(255, 250, 238, 0.85);
  border: 2px solid #270804;
  display: flex;
  flex-direction: column;
}

.km-summary-tile span {
  font-size: 11px;
  font-weight: 800;
  color: #6b3f2e;
}

.km-summary-tile strong {
  font-size: 16px;
  font-weight: 900;
}

.km-credits-box {
  padding: 12px 14px;
  border-radius: 12px;
  background: rgba(255, 250, 238, 0.85);
  border: 2px solid #270804;
  font-size: 13px;
  line-height: 1.5;
}

.km-credits-box p {
  margin: 5px 0;
}

.km-map-regions-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(175px, 1fr));
  gap: 8px;
  margin-bottom: 14px;
}

.km-map-region-card {
  padding: 10px 12px;
  border-radius: 12px;
  border: 2px solid #270804;
  background: rgba(255, 250, 238, 0.85);
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.km-map-region-card[data-status="Locked"] {
  opacity: 0.48;
}

.km-map-region-card[data-current="true"] {
  background: linear-gradient(180deg, #dcfaf4 0%, #b5efe4 100%);
  border-color: #108476;
}

.km-region-status {
  font-size: 11px;
  font-weight: 900;
  color: #108476;
}

.km-map-beacons h3 {
  margin: 0 0 8px;
  font-size: 13px;
  font-weight: 900;
}

.km-beacon-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.km-arena-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(145px, 1fr));
  gap: 9px;
}

.km-arena-stage-card {
  padding: 12px;
  border-radius: 12px;
  border: 2.2px solid #270804;
  background: rgba(255, 250, 238, 0.86);
  color: #270804;
  font-family: inherit;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 8px;
  align-items: flex-start;
}

.km-arena-stage-head {
  display: flex;
  justify-content: space-between;
  width: 100%;
  align-items: center;
}

.km-boss-tag {
  font-size: 10px;
  font-weight: 900;
  padding: 2px 6px;
  border-radius: 999px;
  background: #c42838;
  color: #fff6e6;
}

.km-arena-medals {
  display: flex;
  gap: 6px;
}

.km-medal-slot[data-earned="false"] {
  opacity: 0.25;
  filter: grayscale(1);
}

.km-arena-stage-sub {
  font-size: 11px;
  font-weight: 700;
  color: #6b3f2e;
  line-height: 1.25;
}

/* ==================== INTERACTIVE WORLD MAP OVERLAY ==================== */
.km-worldmap-panel {
  width: min(1060px, 100%);
  max-height: min(94vh, 840px);
  gap: 11px;
}

.km-worldmap-header {
  align-items: center;
  flex-wrap: wrap;
}

.km-worldmap-title-group {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.km-worldmap-meta-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.km-worldmap-module-badges {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 5px;
}

.km-worldmap-toolbar {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.km-worldmap-zoom-val {
  min-width: 44px;
  text-align: center;
  font-size: 12px;
  font-weight: 900;
  color: #4b2618;
  font-variant-numeric: tabular-nums;
}

.km-worldmap-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 268px;
  gap: 12px;
  flex: 1 1 auto;
  min-height: 0;
}

.km-worldmap-canvas-frame {
  display: flex;
  flex-direction: column;
  gap: 7px;
  min-height: 0;
}

.km-worldmap-canvas {
  width: 100%;
  height: clamp(270px, 52vh, 520px);
  display: block;
  border-radius: 14px;
  border: 2.5px solid #270804;
  background: #e5d1a8;
  cursor: grab;
  touch-action: none;
  box-shadow: inset 0 0 18px rgba(39, 8, 4, 0.22), 0 4px 0 rgba(39, 8, 4, 0.65);
}

.km-worldmap-canvas:active {
  cursor: grabbing;
}

.km-worldmap-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  padding: 5px 10px;
  border-radius: 10px;
  background: rgba(39, 8, 4, 0.08);
  font-size: 11.5px;
  font-weight: 800;
  color: #4f2a1d;
}

.km-legend-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.km-legend-dot {
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  border: 1.6px solid #270804;
}

.km-ld-player { background: #ffe173; }
.km-ld-beacon { background: #30c7a3; transform: rotate(45deg); border-radius: 2px; }
.km-ld-dungeon { background: #6a4ca8; }
.km-ld-cleared { background: #2ec88b; }
.km-ld-scan { background: #5cd8f1; }

.km-worldmap-sidebar {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-height: 0;
  max-height: clamp(290px, 57vh, 560px);
}

.km-worldmap-selected-card {
  padding: 10px 12px;
  border-radius: 13px;
  background: rgba(255, 250, 238, 0.9);
  border: 2.2px solid #270804;
  box-shadow: 0 3px 0 rgba(39, 8, 4, 0.6);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.km-map-selected-head {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.km-map-selected-kicker {
  font-size: 10px;
  font-weight: 900;
  letter-spacing: 0.1em;
  color: #108476;
}

.km-map-selected-sub {
  font-size: 11.5px;
  font-weight: 700;
  color: #6b3f2e;
}

.km-worldmap-beacons-head {
  font-size: 12px;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: #5a3122;
}

.km-worldmap-beacon-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.km-map-beacon-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  text-align: left;
  padding: 7px 10px;
  border-radius: 10px;
  border: 2px solid #270804;
  background: rgba(255, 250, 238, 0.85);
  color: #270804;
  font-family: inherit;
  cursor: pointer;
}

.km-map-beacon-item.km-beacon-selected {
  background: linear-gradient(180deg, #dcfaf4 0%, #b5efe4 100%);
  border-color: #0e6b60;
}

.km-beacon-dot {
  width: 10px;
  height: 10px;
  transform: rotate(45deg);
  border-radius: 2px;
  background: #30c7a3;
  border: 1.6px solid #270804;
  flex-shrink: 0;
}

.km-beacon-dot[data-active="true"] {
  background: #ffad51;
}

.km-beacon-copy {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1 1 auto;
}

.km-beacon-copy strong {
  font-size: 12.5px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.km-beacon-copy span {
  font-size: 10.5px;
  font-weight: 700;
  color: #6b3f2e;
}

.km-beacon-here {
  font-size: 9.5px;
  font-weight: 900;
  padding: 2px 6px;
  border-radius: 999px;
  background: #270804;
  color: #ffd86f;
  flex-shrink: 0;
}

/* ==================== INVENTORY TROPHIES & LORE CODEX ==================== */
.km-codex-sections {
  display: flex;
  flex-direction: column;
  gap: 15px;
}

.km-codex-section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 8px;
}

.km-codex-section-head h3 {
  margin: 0;
  font-size: 14px;
  font-weight: 900;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: #5b3121;
}

.km-codex-pills {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 6px;
}

.km-codex-progress-wrap {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.km-codex-progress-track {
  width: 112px;
  height: 9px;
  border-radius: 999px;
  background: rgba(39, 8, 4, 0.16);
  border: 1.8px solid #270804;
  overflow: hidden;
}

.km-codex-progress-fill {
  height: 100%;
  background: linear-gradient(90deg, #10a090, #f5b942);
}

.km-codex-progress-pct {
  font-size: 12px;
  font-weight: 900;
  color: #270804;
  font-variant-numeric: tabular-nums;
}

.km-races-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 8px;
}

.km-race-badge-card {
  min-width: 0;
  overflow: hidden;
  padding: 8px 10px;
  border-radius: 11px;
  border: 2px solid #270804;
  background: rgba(255, 250, 238, 0.85);
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.km-race-badge-card[data-completed="true"] {
  background: linear-gradient(180deg, #dcfaf4 0%, #b5efe4 100%);
  border-color: #0e6b60;
}

.km-race-badge-top {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 6px;
  min-width: 0;
  font-size: 12px;
}

.km-race-badge-top strong {
  min-width: 0;
  overflow-wrap: anywhere;
  line-height: 1.25;
}

.km-race-time-pill {
  flex-shrink: 0;
  white-space: nowrap;
  font-size: 10.5px;
  font-weight: 900;
  padding: 2px 6px;
  border-radius: 999px;
  background: #270804;
  color: #ffe588;
  font-variant-numeric: tabular-nums;
}

.km-race-badge-meta {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  min-width: 0;
  font-size: 11px;
  font-weight: 800;
  color: #5b3121;
}

.km-race-status {
  color: #108476;
}

.km-arena-mini-ribbon {
  display: grid;
  grid-template-columns: repeat(10, minmax(0, 1fr));
  gap: 5px;
}

.km-arena-mini-cell {
  padding: 6px 4px;
  border-radius: 9px;
  border: 1.8px solid #270804;
  background: rgba(255, 250, 238, 0.86);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
}

.km-arena-mini-cell[data-boss="true"] {
  border-color: #a82032;
}

.km-arena-mini-cell[data-hitless="true"] {
  background: linear-gradient(180deg, #fff4c8 0%, #f5d87e 100%);
}

.km-arena-mini-num {
  font-size: 11px;
  font-weight: 900;
  color: #270804;
}

.km-arena-mini-medals {
  display: flex;
  gap: 2px;
}

.km-lore-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
  gap: 8px;
}

.km-lore-card {
  display: flex;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 12px;
  border: 2px solid #270804;
  background: linear-gradient(180deg, #fff8e6 0%, #f1dfba 100%);
}

.km-lore-card[data-discovered="false"] {
  opacity: 0.64;
  background: rgba(236, 222, 194, 0.72);
}

.km-lore-icon {
  flex-shrink: 0;
  padding-top: 2px;
}

.km-lore-body {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.km-lore-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 12.5px;
}

.km-lore-state {
  font-size: 9.5px;
  font-weight: 900;
  padding: 1px 6px;
  border-radius: 999px;
  background: #270804;
  color: #f8ecd9;
  flex-shrink: 0;
}

.km-lore-card[data-discovered="true"] .km-lore-state {
  background: #108476;
}

.km-lore-body p {
  margin: 0;
  font-size: 12px;
  line-height: 1.4;
  color: #4f2a1d;
  font-style: italic;
}

.km-trophies-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
  gap: 8px;
}

.km-trophy-card {
  display: flex;
  gap: 9px;
  padding: 8px 10px;
  border-radius: 11px;
  border: 2px solid #270804;
  background: rgba(255, 250, 238, 0.82);
}

.km-trophy-card[data-unlocked="false"] {
  opacity: 0.62;
}

.km-trophy-card[data-unlocked="true"] {
  background: linear-gradient(180deg, #fff8dc 0%, #f4df9e 100%);
  border-color: #b5771b;
}

.km-trophy-icon {
  flex-shrink: 0;
  display: flex;
  align-items: flex-start;
  padding-top: 2px;
}

.km-trophy-copy {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  flex: 1 1 auto;
}

.km-trophy-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 5px;
  font-size: 12.5px;
}

.km-trophy-badge {
  font-size: 9px;
  font-weight: 900;
  padding: 1px 6px;
  border-radius: 999px;
  background: rgba(39, 8, 4, 0.78);
  color: #faf2e1;
  flex-shrink: 0;
}

.km-trophy-card[data-unlocked="true"] .km-trophy-badge {
  background: #108476;
}

.km-trophy-copy p {
  margin: 0;
  font-size: 11.5px;
  line-height: 1.32;
  color: #542d1f;
}

/* ==================== RESPONSIVE: MOBILE, 720p, 1080p, TESLA 16:10 ==================== */
@media (max-width: 860px) {
  .km-worldmap-layout {
    grid-template-columns: 1fr;
  }
  .km-worldmap-canvas {
    height: clamp(220px, 40vh, 340px);
  }
  .km-worldmap-sidebar {
    max-height: 220px;
  }
  .km-arena-mini-ribbon {
    grid-template-columns: repeat(5, minmax(0, 1fr));
  }
}

@media (max-width: 720px) {
  .km-slot-card,
  .km-stat-row,
  .km-opt-row,
  .km-shop-item {
    flex-direction: column;
    align-items: stretch;
  }
  .km-hud-minimap {
    display: none;
  }
  .km-title-actions {
    justify-content: center;
  }
}

/* Narrow Mobile Portrait (<= 640px) */
@media (max-width: 640px) {
  .km-screen-backdrop {
    padding: 8px;
  }
  .km-modal-panel {
    padding: 12px;
    border-radius: 15px;
    max-height: 94vh;
    gap: 10px;
  }
  .km-hud-top-left {
    top: max(10px, env(safe-area-inset-top, 10px));
    left: max(10px, env(safe-area-inset-left, 10px));
    max-width: 58vw;
    gap: 5px;
  }
  .km-hud-hearts svg {
    width: 19px;
    height: 19px;
  }
  .km-hud-energy-wrap {
    width: 136px;
    height: 13px;
  }
  .km-hud-top-right {
    top: max(10px, env(safe-area-inset-top, 10px));
    right: max(10px, env(safe-area-inset-right, 10px));
  }
  .km-hud-top-center {
    top: max(54px, calc(env(safe-area-inset-top, 10px) + 44px));
    width: min(320px, 88vw);
  }
  .km-hud-powers {
    left: max(10px, env(safe-area-inset-left, 10px));
    bottom: max(12px, env(safe-area-inset-bottom, 12px));
    gap: 6px;
  }
  .km-power-medallion {
    width: 46px;
    height: 46px;
  }
  .km-power-ring-svg {
    width: 46px;
    height: 46px;
  }
  .km-trophies-grid,
  .km-lore-list,
  .km-modules-grid {
    grid-template-columns: 1fr;
  }
}

/* Landscape Mobile (height <= 500px) */
@media (max-height: 500px) {
  .km-screen-backdrop {
    padding: 6px 12px;
  }
  .km-modal-panel {
    padding: 10px 14px;
    max-height: 96vh;
    gap: 7px;
  }
  .km-modal-header {
    padding-bottom: 6px;
  }
  .km-hud-top-left {
    top: 6px;
    left: 10px;
    gap: 4px;
  }
  .km-hud-hearts svg {
    width: 18px;
    height: 18px;
  }
  .km-hud-energy-wrap {
    width: 146px;
    height: 12px;
  }
  .km-hud-top-right {
    top: 6px;
    right: 10px;
  }
  .km-hud-minimap {
    display: none;
  }
  .km-hud-top-center {
    top: 6px;
    width: min(340px, 44vw);
  }
  .km-hud-boss-track {
    height: 12px;
  }
  .km-hud-powers {
    left: 10px;
    bottom: 8px;
    gap: 6px;
  }
  .km-power-medallion {
    width: 44px;
    height: 44px;
  }
  .km-power-ring-svg {
    width: 44px;
    height: 44px;
  }
  .km-hud-bottom-center {
    bottom: 8px;
  }
  .km-worldmap-canvas {
    height: clamp(180px, 52vh, 260px);
  }
}

/* Tesla Widescreen (16:10) & Large Displays (1920x1080+) */
@media (min-width: 1100px) and (max-aspect-ratio: 17/10) {
  .km-hud-top-left {
    top: max(18px, env(safe-area-inset-top, 18px));
    left: max(22px, env(safe-area-inset-left, 22px));
  }
  .km-hud-top-right {
    top: max(18px, env(safe-area-inset-top, 18px));
    right: max(22px, env(safe-area-inset-right, 22px));
  }
  .km-hud-powers {
    left: max(22px, env(safe-area-inset-left, 22px));
    bottom: max(22px, env(safe-area-inset-bottom, 22px));
  }
  .km-btn {
    min-height: 38px;
  }
}

@media (min-width: 1600px) {
  .km-modal-panel {
    width: min(940px, 92vw);
  }
  .km-worldmap-panel {
    width: min(1160px, 94vw);
  }
}
`;

/**
 * Callback-driven Storybook UI Coordinator binding cleanly to `#app` (separate layer
 * above `#game-canvas`) without importing `src/sim/*` or `src/app/*`.
 */
export class UiManager {
  readonly hud: HudOverlay;
  readonly title: TitleScreen;
  readonly inventory: InventoryScreen;
  readonly options: OptionsScreen;
  readonly pause: PauseOverlay;
  readonly map: MapOverlay;
  readonly shop: ShopOverlay;
  readonly dialog: DialogOverlay;

  private rootEl: HTMLDivElement | null = null;
  private optionsOpen = false;
  private lastCtx: UiRenderContext | null = null;

  constructor(callbacks: UiCallbacks) {
    this.hud = new HudOverlay();

    this.title = new TitleScreen({
      onStartNewGame: (slot, diff) => callbacks.onStartNewGame(slot, diff),
      onContinueGame: (slot) => callbacks.onContinueGame(slot),
      onDeleteSlot: (slot) => callbacks.onDeleteSlot(slot),
      onOpenOptions: () => this.openOptions(),
      onLoadCustomPack: () => callbacks.onLoadCustomPack(),
      onToggleArtPackMode: (mode) => callbacks.onToggleArtPackMode(mode),
    });

    this.inventory = new InventoryScreen({
      onUpgradeStat: (stat) => callbacks.onUpgradeStat(stat),
      onDowngradeStat: (stat) => callbacks.onDowngradeStat(stat),
      onToggleModule: (mod) => callbacks.onToggleModule(mod),
      onClose: () => callbacks.onCloseInventory(),
    });

    this.options = new OptionsScreen({
      onUpdateOptions: (patch) => callbacks.onUpdateOptions(patch),
      onChangeDifficulty: (diff) => callbacks.onChangeDifficulty?.(diff),
      onLoadCustomPack: () => callbacks.onLoadCustomPack(),
      onToggleArtPackMode: (mode) => callbacks.onToggleArtPackMode(mode),
      onRebindListeningChange: (listening) =>
        callbacks.onRebindListeningChange?.(listening),
      onClose: () => this.closeOptions(),
    });

    this.pause = new PauseOverlay({
      onResume: () => callbacks.onResume(),
      onOpenInventory: () => callbacks.onOpenInventory(),
      onOpenMap: () => callbacks.onOpenMap(),
      onOpenOptions: () => this.openOptions(),
      onSaveGame: () => callbacks.onSaveGame(),
      onReturnToTitle: () => {
        this.optionsOpen = false;
        callbacks.onReturnToTitle();
      },
      onRespawn: () => callbacks.onRespawn(),
      onContinueAfterVictory: () => callbacks.onContinueAfterVictory(),
      onOpenCredits: () => callbacks.onOpenCredits(),
      onTeleportToCheckpoint: (cpId, sceneId, pos) =>
        callbacks.onTeleportToCheckpoint?.(cpId, sceneId, pos),
      onStartArenaStage: (stageIdx) => callbacks.onStartArenaStage?.(stageIdx),
    });

    this.map = new MapOverlay({
      onClose: () => callbacks.onResume(),
      onTeleportToCheckpoint: (cpId, sceneId, pos) =>
        callbacks.onTeleportToCheckpoint?.(cpId, sceneId, pos),
    });

    this.shop = new ShopOverlay({
      onBuyShopItem: (itemId) => callbacks.onBuyShopItem(itemId),
      onClose: () => callbacks.onCloseShop(),
    });

    this.dialog = new DialogOverlay({
      onAdvanceDialog: () => callbacks.onAdvanceDialog(),
      onCloseDialog: () => callbacks.onCloseDialog(),
    });
  }

  /** Mount the dedicated `#km-ui-root` overlay inside `#app` above `#game-canvas`. */
  mount(appContainer: HTMLElement): void {
    if (typeof document === 'undefined') return;
    this.dispose();
    this.injectStylesOnce();

    const root = document.createElement('div');
    root.id = 'km-ui-root';
    root.className = 'km-ui-root';
    root.setAttribute('data-colorblind', 'none');

    this.hud.mount(root);
    this.title.mount(root);
    this.inventory.mount(root);
    this.shop.mount(root);
    this.dialog.mount(root);
    this.pause.mount(root);
    this.map.mount(root);
    this.options.mount(root);

    appContainer.appendChild(root);
    this.rootEl = root;
  }

  openOptions(): void {
    this.optionsOpen = true;
    if (this.lastCtx) {
      this.update(this.lastCtx);
    }
  }

  closeOptions(): void {
    this.optionsOpen = false;
    if (this.lastCtx) {
      this.update(this.lastCtx);
    }
  }

  isOptionsOpen(): boolean {
    return this.optionsOpen;
  }

  /** Forward simulation events (level-ups, toasts, achievements, boss alerts) to the HUD banner. */
  pushSimEvents(events: readonly SimEvent[]): void {
    this.hud.pushSimEvents(events);
  }

  /** Route Gamepad D-Pad/Left-Stick or Keyboard menu navigation to the active screen. */
  handleMenuNav(action: MenuNavAction | null): void {
    if (!action || !this.lastCtx) return;

    if (this.optionsOpen) {
      this.options.handleMenuNav(action);
      return;
    }

    const mode = this.lastCtx.state.mode;
    switch (mode) {
      case 'Title':
        this.title.handleMenuNav(action);
        break;
      case 'Upgrades':
        this.inventory.handleMenuNav(action);
        break;
      case 'Shop':
        this.shop.handleMenuNav(action);
        break;
      case 'Dialog':
        this.dialog.handleMenuNav(action);
        break;
      case 'Map':
        this.map.handleMenuNav(action);
        break;
      case 'Paused':
      case 'ArenaSelect':
      case 'Victory':
      case 'Credits':
      case 'GameOver':
        this.pause.handleMenuNav(action);
        break;
      default:
        break;
    }
  }

  /** Synchronize all active UI layers with the latest simulation, save, options, and device state. */
  update(ctx: UiRenderContext): void {
    this.lastCtx = ctx;
    if (!this.rootEl) return;

    this.rootEl.setAttribute('data-colorblind', ctx.options.render.colorBlindMode);

    const mode = ctx.state.mode;
    const showHud =
      mode === 'Playing' ||
      mode === 'Intro' ||
      mode === 'Dialog' ||
      mode === 'Paused' ||
      mode === 'Upgrades' ||
      mode === 'Shop' ||
      mode === 'Map' ||
      mode === 'ArenaSelect';

    // Hide underlying modals while Options sub-modal is open
    const showTitle = mode === 'Title' && !this.optionsOpen;
    const showInventory = mode === 'Upgrades' && !this.optionsOpen;
    const showShop = mode === 'Shop' && !this.optionsOpen;
    const showDialog = mode === 'Dialog' && !this.optionsOpen;
    const showMap = mode === 'Map' && !this.optionsOpen;
    const showPauseFamily =
      (mode === 'Paused' ||
        mode === 'ArenaSelect' ||
        mode === 'Victory' ||
        mode === 'Credits' ||
        mode === 'GameOver') &&
      !this.optionsOpen;

    this.hud.setVisible(showHud);
    if (showHud) {
      this.hud.update({
        state: ctx.state,
        options: ctx.options,
        activeDevice: ctx.activeDevice,
        scene: ctx.scene,
        metrics: ctx.metrics,
        interactPrompt: ctx.interactPrompt,
      });
    }

    this.title.setVisible(showTitle);
    if (showTitle) {
      this.title.update({
        saveRoot: ctx.saveRoot,
        options: ctx.options,
        activeDevice: ctx.activeDevice,
        customPack: ctx.customPack,
      });
    }

    this.inventory.setVisible(showInventory);
    if (showInventory) {
      this.inventory.update({
        state: ctx.state,
        options: ctx.options,
        activeDevice: ctx.activeDevice,
        saveRoot: ctx.saveRoot,
      });
    }

    this.shop.setVisible(showShop);
    if (showShop) {
      this.shop.update({
        state: ctx.state,
        options: ctx.options,
        activeDevice: ctx.activeDevice,
        items: ctx.shopItems ?? [],
        merchantTitle: ctx.merchantTitle,
      });
    }

    this.dialog.setVisible(showDialog);
    if (showDialog) {
      this.dialog.update({
        state: ctx.state,
        options: ctx.options,
        activeDevice: ctx.activeDevice,
      });
    }

    this.map.setVisible(showMap);
    if (showMap) {
      this.map.update({
        state: ctx.state,
        options: ctx.options,
        activeDevice: ctx.activeDevice,
        scene: ctx.scene,
      });
    }

    this.pause.setVisible(showPauseFamily);
    if (showPauseFamily) {
      this.pause.update({
        state: ctx.state,
        options: ctx.options,
        activeDevice: ctx.activeDevice,
      });
    }

    this.options.setVisible(this.optionsOpen);
    if (this.optionsOpen) {
      this.options.update({
        options: ctx.options,
        difficulty: ctx.state.difficulty,
        activeDevice: ctx.activeDevice,
        customPack: ctx.customPack,
      });
    }
  }

  dispose(): void {
    this.hud.dispose();
    this.title.dispose();
    this.inventory.dispose();
    this.options.dispose();
    this.pause.dispose();
    this.map.dispose();
    this.shop.dispose();
    this.dialog.dispose();
    if (this.rootEl && this.rootEl.parentElement) {
      this.rootEl.parentElement.removeChild(this.rootEl);
    }
    this.rootEl = null;
    this.optionsOpen = false;
  }

  private injectStylesOnce(): void {
    if (typeof document === 'undefined') return;
    if (document.getElementById(UI_STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = UI_STYLE_ID;
    style.textContent = STORYBOOK_UI_CSS;
    document.head.appendChild(style);
  }
}
