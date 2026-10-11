export default function NotFound() {
  return (
    <section className="section">
      <div className="wrap center stack">
        <p className="px" style={{ fontSize: "1.4rem" }}>404</p>
        <p className="dim">GAME OVER. That page doesn't exist.</p>
        <div>
          <a href="/" className="btn">Continue?</a>
        </div>
      </div>
    </section>
  );
}
