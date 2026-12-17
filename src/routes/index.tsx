import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { LotCardView } from "@/components/lot-card";
import { Countdown } from "@/components/countdown";
import { SilentFilm, youtubeId } from "@/components/silent-film";
import { stillOnFloor } from "@/lib/maison/countdown-text";
import { useServerNow as useNow } from "@/lib/maison/server-clock";
import { Shell } from "@/components/shell";
import { getHome } from "@/lib/maison/api";
import { auctionSearch } from "@/lib/maison/search";
import { useFreshData } from "@/lib/use-live";

export const Route = createFileRoute("/")({
  loader: () => getHome(),
  component: Home,
});

type BoardLot = { title: string; image: string; video: string | null; imageSourceUrl?: string | null };

function sourceUrl(lot: unknown): string | null {
  if (!lot || typeof lot !== "object") return null;
  const value = (lot as { imageSourceUrl?: unknown }).imageSourceUrl;
  return typeof value === "string" ? value : null;
}

function useHoldFilm(enabled: boolean) {
  const [playing, setPlaying] = useState(false);
  const timer = useRef<number | null>(null);
  const origin = useRef<{ x: number; y: number } | null>(null);
  const clear = () => {
    if (timer.current != null) window.clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => clear, []);
  useEffect(() => {
    if (!playing) return;
    const born = performance.now();
    const stop = () => {
      if (performance.now() - born < 450) return;
      setPlaying(false);
    };
    window.addEventListener("scroll", stop, { capture: true, passive: true });
    return () => window.removeEventListener("scroll", stop, { capture: true });
  }, [playing]);
  if (!enabled) return { playing: false, handlers: {} };
  return {
    playing,
    handlers: {
      onPointerDown: (event: React.PointerEvent) => {
        if (event.button !== 0) return;
        origin.current = { x: event.clientX, y: event.clientY };
        clear();
        timer.current = window.setTimeout(() => setPlaying(true), 5000);
      },
      onPointerMove: (event: React.PointerEvent) => {
        if (!origin.current || timer.current == null) return;
        const dx = event.clientX - origin.current.x;
        const dy = event.clientY - origin.current.y;
        if (dx * dx + dy * dy > 196) clear();
      },
      onPointerUp: () => clear(),
      onPointerCancel: () => clear(),
      onContextMenu: (event: React.MouseEvent) => event.preventDefault(),
    },
  };
}

function BoardStill({ lot, playing }: { lot: BoardLot; playing: boolean }) {
  const film = youtubeId(sourceUrl(lot));
  return (
    <>
      <img
        src={lot.image}
        alt=""
        draggable={false}
        className="absolute inset-0 h-full w-full object-cover object-[center_40%]"
      />
      {playing && film ? (
        <SilentFilm videoId={film} title={lot.title} poster={lot.image} fallback="poster" className="absolute inset-0 h-full w-full" />
      ) : playing && lot.video ? (
        <video src={lot.video} className="absolute inset-0 h-full w-full object-cover" autoPlay muted loop playsInline poster={lot.image} />
      ) : null}
    </>
  );
}

function BoardCaption({
  title,
  summary,
  endsAt,
  startsAt,
  phase,
  bidCount,
  serverNow,
  slug,
  film,
  playing,
  heading,
}: {
  title: string;
  summary: string;
  endsAt: string;
  startsAt: string;
  phase: string;
  bidCount?: number;
  serverNow?: string | null;
  slug: string;
  film: string | null;
  playing: boolean;
  heading: "h1" | "h2";
}) {
  const Title = heading;
  return (
    <div className="board-caption relative z-10 mx-auto flex w-full max-w-4xl flex-col items-center px-5 pb-12 text-center [text-shadow:0_1px_18px_rgba(0,0,0,0.45)] sm:px-8 sm:pb-16 lg:pb-20">
      <Reveal>
        <Title className="max-w-3xl text-[1.15rem] font-medium uppercase leading-snug tracking-[0.1em] sm:text-3xl sm:tracking-[0.14em] lg:text-[2.75rem] lg:leading-tight lg:tracking-[0.16em]">
          {title}
        </Title>
        <p className="mt-3 text-[11px] uppercase tracking-[0.22em] text-white sm:mt-4 sm:text-[12px] sm:tracking-[0.26em]">
          <Countdown end={endsAt} start={startsAt} phase={phase} bidCount={bidCount} serverNow={serverNow} />
        </p>
        <p className="mx-auto mt-3 line-clamp-2 max-w-xl text-[13px] leading-5 text-white/90 sm:mt-4 sm:line-clamp-3 sm:text-sm sm:leading-6">
          {summary}
        </p>
        <Link
          to="/lots/$slug"
          params={{ slug }}
          className="pointer-events-auto mt-5 inline-flex min-h-11 items-center border border-white px-8 text-[11px] uppercase tracking-[0.24em] text-white sm:mt-7 sm:px-10"
        >
          Discover
        </Link>
        {film && !playing ? (
          <p className="mt-4 text-[10px] uppercase tracking-[0.28em] text-white/80">Hold to watch</p>
        ) : null}
      </Reveal>
    </div>
  );
}

function Reveal({ children, className = "" }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) setOn(true);
      },
      { threshold: 0.28, rootMargin: "0px 0px -8% 0px" },
    );
    io.observe(node);
    return () => io.disconnect();
  }, []);
  return (
    <div
      ref={ref}
      className={`transition-all duration-[1100ms] ease-out ${on ? "translate-y-0 opacity-100" : "translate-y-8 opacity-0"} ${className}`}
    >
      {children}
    </div>
  );
}

function Home() {
  const data = useFreshData(Route.useLoaderData(), () => getHome());
  const now = useNow(data.serverNow);
  const live = data.live.filter((lot) => stillOnFloor(lot, now));
  const upcoming = data.upcoming.filter((lot) => stillOnFloor(lot, now));
  const boards = (data.billboards.length ? data.billboards : live.map((lot) => ({ ...lot, video: null })))
    .filter((lot) => stillOnFloor(lot, now))
    .slice(0, 4);
  const hero = boards[0];
  const splits = boards.slice(1);
  const heroHold = useHoldFilm(Boolean(hero && youtubeId(sourceUrl(hero))));
  const secondHold = useHoldFilm(Boolean(splits[0] && youtubeId(sourceUrl(splits[0]))));
  const thirdHold = useHoldFilm(Boolean(splits[1] && youtubeId(sourceUrl(splits[1]))));
  const splitHolds = [secondHold, thirdHold];
  return (
    <Shell>
      {hero ? (
        <section
          className="board-frame relative isolate flex min-h-[100svh] items-end justify-center overflow-hidden bg-[#141414] text-white select-none [-webkit-touch-callout:none]"
          {...heroHold.handlers}
          onClickCapture={(event) => {
            if (!heroHold.playing) return;
            event.preventDefault();
            event.stopPropagation();
          }}
        >
          <BoardStill lot={hero} playing={heroHold.playing} />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/50 via-black/15 to-black/60" />
          <BoardCaption
            heading="h1"
            title={hero.title}
            summary={hero.summary}
            endsAt={hero.endsAt}
            startsAt={hero.startsAt}
            phase={hero.phase}
            bidCount={hero.bidCount}
            serverNow={data.serverNow}
            slug={hero.slug}
            film={youtubeId(sourceUrl(hero))}
            playing={heroHold.playing}
          />
        </section>
      ) : null}

      {splits.map((lot, index) => {
        const hold = splitHolds[index];
        const playing = hold?.playing ?? false;
        return (
          <section
            key={lot.id}
            className="board-frame relative isolate flex min-h-[100svh] items-end justify-center overflow-hidden bg-[#141414] text-white select-none [-webkit-touch-callout:none]"
            {...(hold?.handlers ?? {})}
            onClickCapture={(event) => {
              if (!playing) return;
              event.preventDefault();
              event.stopPropagation();
            }}
          >
            <BoardStill lot={lot} playing={playing} />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/50 via-black/15 to-black/60" />
            <BoardCaption
              heading="h2"
              title={lot.title}
              summary={lot.summary}
              endsAt={lot.endsAt}
              startsAt={lot.startsAt}
              phase={lot.phase}
              bidCount={lot.bidCount}
              slug={lot.slug}
              film={youtubeId(sourceUrl(lot))}
              playing={playing}
            />
          </section>
        );
      })}

      <section className="mx-auto max-w-6xl px-4 py-16">
        <div className="mb-12 flex items-end justify-between">
          <h2 className="text-2xl font-medium uppercase tracking-[0.16em]">Now selling</h2>
          <Link to="/auctions" search={auctionSearch({ phase: "live" })} className="text-[11px] uppercase tracking-[0.18em]">
            View all
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-x-3 gap-y-10 sm:gap-x-6 md:grid-cols-3 lg:gap-x-8 lg:gap-y-16 xl:grid-cols-4">
          {live.map((lot) => (
            <LotCardView key={lot.id} lot={lot} />
          ))}
        </div>
        {live.length === 0 ? <p className="text-sm text-muted">Nothing is live right now.</p> : null}
      </section>

      {upcoming.length ? (
        <section className="mx-auto max-w-6xl px-4 pb-20">
          <h2 className="text-2xl font-medium uppercase tracking-[0.16em]">Upcoming</h2>
          <div className="mt-10 grid grid-cols-2 gap-x-3 gap-y-10 sm:gap-x-6 md:grid-cols-3 lg:gap-x-8 lg:gap-y-14 xl:grid-cols-4">
            {upcoming.map((lot) => (
              <LotCardView key={lot.id} lot={lot} />
            ))}
          </div>
        </section>
      ) : null}
    </Shell>
  );
}
