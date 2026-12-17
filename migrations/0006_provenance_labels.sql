-- 0006 — honest provenance labels (QA H5). LABELS ONLY: no image, title,
-- price, bid or account is changed. Runs automatically; safe to re-run.
--
-- 19 files under public/maison/ are byte-identical (md5) to AI renders in the
-- original project's artifacts/imagine_images/. They are not photographs of
-- any lot, so lots using them are labelled "ai_illustration" and the lot page
-- says so. 6 more files have no known source and keep "unknown_source".
update lots set image_kind = 'ai_illustration'
 where image_kind = 'unknown_source'
   and image in (
     '/maison/billboard-parure.jpg', '/maison/billboard-tiara.jpg', '/maison/bullion.jpg',
     '/maison/cuff.jpg', '/maison/earrings.jpg', '/maison/hero.jpg', '/maison/pearls.jpg',
     '/maison/signed-bangle.jpg', '/maison/signed-cuff-dia.jpg', '/maison/signed-drops.jpg',
     '/maison/signed-emerald.jpg', '/maison/signed-gold.jpg', '/maison/signed-links.jpg',
     '/maison/signed-onyx.jpg', '/maison/signed-oval.jpg', '/maison/signed-pearls.jpg',
     '/maison/signed-riviere.jpg', '/maison/signed-ruby.jpg', '/maison/signed-sapphire.jpg',
     '/maison/signet.jpg'
   );

-- Two provenance sentences were demo seed text presented as fact ("the
-- photograph is the house record of this lot", "papers on file with the
-- house"). Nothing backs them, so they are withdrawn and the reason recorded.
-- Only rows holding EXACTLY that seed text are touched.
update lots
   set provenance = null,
       verification_note = 'Provenance sentence withdrawn on 2026-11-07: it was demo seed text, not a verified record.'
 where provenance in (
   'Signed piece, offered from a private collection. The photograph is the house record of this lot.',
   'European private collection. Papers on file with the house.'
 );
