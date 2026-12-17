/** Mobile home boards: trim studio-gray above and below the piece. Full width is kept. */
export const PHOTO_CROP: Record<string, { y: number; h: number; ratio: number }> = {
  "/maison/c30-31.jpg": { y: 0.0735, h: 0.8382, ratio: 1.1886 },
  "/maison/hj-CRH4300800.jpg": { y: 0.2208, h: 0.5167, ratio: 1.9355 },
  "/maison/hj-CRH4312100.jpg": { y: 0.15, h: 0.5833, ratio: 1.7143 },
  "/maison/hj-CRH4371400.jpg": { y: 0.2375, h: 0.5083, ratio: 1.9672 },
  "/maison/hj-CRH4385800.jpg": { y: 0.175, h: 0.5792, ratio: 1.7266 },
  "/maison/hj-CRH4405900.jpg": { y: 0.2333, h: 0.5625, ratio: 1.7778 },
  "/maison/hj-CRH4411000.jpg": { y: 0.2417, h: 0.4958, ratio: 2.0168 },
  "/maison/hj-CRH5000102.jpg": { y: 0.2333, h: 0.55, ratio: 1.8182 },
  "/maison/hj-CRH5000146.jpg": { y: 0.1208, h: 0.7542, ratio: 1.326 },
  "/maison/hj-CRH6034417.jpg": { y: 0.2667, h: 0.4583, ratio: 2.1818 },
  "/maison/hj-CRH6044117.jpg": { y: 0.2542, h: 0.5, ratio: 2.0 },
  "/maison/hj-CRH6045217.jpg": { y: 0.1417, h: 0.7583, ratio: 1.3187 },
  "/maison/hj-CRH7000679.jpg": { y: 0.0, h: 0.8042, ratio: 1.2435 },
  "/maison/hj-CRH7000716.jpg": { y: 0.0417, h: 0.8083, ratio: 1.2371 },
  "/maison/hj-CRH8000125.jpg": { y: 0.2792, h: 0.4417, ratio: 2.2642 },
  "/maison/hj-CRH8000738.jpg": { y: 0.3167, h: 0.2917, ratio: 3.4286 },
  "/maison/hj-CRH8000740.jpg": { y: 0.1708, h: 0.6375, ratio: 1.5686 },
  "/maison/hj-CRH8001099.jpg": { y: 0.3583, h: 0.2917, ratio: 3.4286 },
  "/maison/hj-CRH8001260.jpg": { y: 0.2167, h: 0.5208, ratio: 1.92 },
  "/maison/hj-CRN8503300.jpg": { y: 0.1667, h: 0.6167, ratio: 1.6216 },
  "/maison/signed-drops.jpg": { y: 0.285, h: 0.715, ratio: 1.049 },
  "/maison/signed-riviere.jpg": { y: 0.2475, h: 0.7525, ratio: 0.9967 },
  "/maison/signed-ruby.jpg": { y: 0.245, h: 0.755, ratio: 0.9934 },
};

export function photoCrop(src: string) {
  const path = src.split('?')[0] ?? src;
  return PHOTO_CROP[path] ?? null;
}
