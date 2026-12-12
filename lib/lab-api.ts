/** On our own domain, so browsers send it the login cookie. */
export const LAB_API =
  process.env.NODE_ENV === "development" ? "" : "https://api.cultistcircle.com";
