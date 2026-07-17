/**
 * App banner shown at the top of the non-gameplay pages (login/register,
 * join, lobby, host dashboard, admin) so the brand is consistent everywhere
 * except Play/Present — those two are deliberately edge-to-edge, full-screen
 * game/presenter views with no chrome (see their own file comments).
 */
export default function Banner() {
  return (
    <div className="app-banner">
      <img src="/favicon.svg" alt="" className="app-banner-icon" />
      <span className="app-banner-title">Vichara</span>
    </div>
  );
}
