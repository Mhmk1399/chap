export function Art({
  slug: requested,
  hero = false,
}: {
  slug: string;
  hero?: boolean;
}) {
  const slug = hero
    ? "hero"
    : ["card", "flyer", "label", "banner", "box", "letterhead"].includes(
          requested,
        )
      ? requested
      : "card";
  return (
    <div aria-hidden className={"art " + slug} dir="ltr">
      {slug === "hero" ? (
        <>
          <div className="poster">
            <strong>forma</strong>
            <small>STUDIO • 01</small>
            <i />
            <i />
            <i />
          </div>
          <div className="sample">
            <b>✳︎</b> pika<span>print studio</span>
          </div>
          <div className="stamp">✳</div>
          <div className="ticket">
            <strong>studio.</strong>
            <i />
            <i />
            <i />
          </div>
        </>
      ) : (
        <>
          <div className="paper back">
            <b>✳</b>
          </div>
          <div className="paper face">
            <i />
            <strong>
              {
                {
                  card: "nōva",
                  flyer: "forma",
                  label: "✳",
                  banner: "EXPO",
                  box: "mio",
                  letterhead: "pika",
                }[slug]
              }
            </strong>
          </div>
        </>
      )}
    </div>
  );
}
