export interface SpriteFrame {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface CharacterSprite {
  readonly name: string;
  readonly url: string;
  readonly scale: number;
  readonly frameDurationMs: number;
  readonly frames: readonly SpriteFrame[];
}

/**
 * Tọa độ cắt chính xác từng khung hình (bounding box) của sprite sheet,
 * loại bỏ khung avatar/icon thừa ở cuối sheet để animation mượt và không bị lệch.
 */
export const CHARACTER_SPRITES: readonly CharacterSprite[] = [
  {
    name: 'Vegeta',
    url: './assets/vegeta.png',
    scale: 1.0,
    frameDurationMs: 150,
    frames: [
      // Row 1 (8 frames)
      { x: 12, y: 43, w: 23, h: 51 },
      { x: 49, y: 43, w: 24, h: 51 },
      { x: 91, y: 43, w: 27, h: 51 },
      { x: 130, y: 41, w: 57, h: 53 },
      { x: 198, y: 41, w: 67, h: 53 },
      { x: 282, y: 39, w: 77, h: 55 },
      { x: 368, y: 11, w: 137, h: 83 },
      { x: 514, y: 11, w: 137, h: 83 },
      // Row 2 (10 frames — đã gộp hạt aura vào khung tương ứng, bỏ icon chân dung cuối)
      { x: 5, y: 107, w: 51, h: 83 },
      { x: 71, y: 111, w: 54, h: 79 },
      { x: 134, y: 138, w: 24, h: 52 },
      { x: 173, y: 138, w: 30, h: 52 },
      { x: 211, y: 138, w: 35, h: 52 },
      { x: 254, y: 138, w: 40, h: 52 },
      { x: 303, y: 138, w: 45, h: 52 },
      { x: 353, y: 129, w: 47, h: 61 },
      { x: 410, y: 124, w: 51, h: 66 },
      { x: 471, y: 124, w: 54, h: 66 }
    ]
  },
  {
    name: 'Goku',
    url: './assets/goku.png',
    scale: 0.72,
    frameDurationMs: 140,
    frames: [
      // Row 1 (12 frames)
      { x: 13, y: 58, w: 25, h: 55 },
      { x: 58, y: 64, w: 30, h: 49 },
      { x: 112, y: 63, w: 31, h: 50 },
      { x: 158, y: 47, w: 51, h: 66 },
      { x: 227, y: 47, w: 54, h: 66 },
      { x: 298, y: 47, w: 51, h: 66 },
      { x: 368, y: 47, w: 54, h: 66 },
      { x: 437, y: 47, w: 51, h: 66 },
      { x: 511, y: 47, w: 54, h: 66 },
      { x: 586, y: 22, w: 94, h: 91 },
      { x: 703, y: 46, w: 63, h: 67 },
      { x: 793, y: 12, w: 149, h: 101 },
      // Row 2 (12 frames — bỏ icon chân dung cuối)
      { x: 4, y: 194, w: 131, h: 107 },
      { x: 154, y: 221, w: 90, h: 80 },
      { x: 259, y: 238, w: 50, h: 63 },
      { x: 324, y: 234, w: 53, h: 67 },
      { x: 391, y: 235, w: 51, h: 66 },
      { x: 460, y: 246, w: 25, h: 55 },
      { x: 504, y: 246, w: 28, h: 55 },
      { x: 549, y: 245, w: 79, h: 56 },
      { x: 645, y: 149, w: 126, h: 152 },
      { x: 790, y: 137, w: 121, h: 164 },
      { x: 932, y: 223, w: 70, h: 78 },
      { x: 1028, y: 222, w: 71, h: 79 }
    ]
  }
];
