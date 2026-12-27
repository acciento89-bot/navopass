import type { Metadata } from "next";
import type { Locale } from "./i18n";

// NavoPass serves both languages at each existing public URL. Use that single
// canonical path; do not advertise separate language URLs that do not exist.
const content = {
  "/preise": {
    de: { title: "Preise für Free, Plus, Family und Business", description: "Vergleiche die NavoPass-Tarife für digitale Objektpässe, QR-Codes, gemeinsame Bereiche und Serviceplanung." },
    en: { title: "Free, Plus, Family and Business pricing", description: "Compare NavoPass plans for digital asset passes, QR codes, shared workspaces and service planning." },
  },
  "/kontakt": {
    de: { title: "Kontakt und Support", description: "Fragen zu NavoPass, deinem Konto oder der geschäftlichen Nutzung? Hier findest du Kontaktformular, E-Mail und weitere Kontaktmöglichkeiten." },
    en: { title: "Contact and support", description: "Questions about NavoPass, your account or business use? Find the contact form, email and other ways to contact us." },
  },
  "/impressum": {
    de: { title: "Impressum und Anbieterkennzeichnung", description: "Rechtliche Anbieterangaben und Kontaktmöglichkeiten des digitalen Dienstes NavoPass von Kamilunavo." },
    en: { title: "Legal notice and provider information", description: "Legal provider information and contact details for the NavoPass digital service from Kamilunavo." },
  },
  "/datenschutz": {
    de: { title: "Datenschutzerklärung", description: "Informationen zur Verarbeitung personenbezogener Daten bei NavoPass, zu Konten, Objektpässen, Freigaben, Cookies und deinen Datenschutzrechten." },
    en: { title: "Privacy policy", description: "Information about personal data processing in NavoPass, including accounts, asset passes, sharing, cookies and your privacy rights." },
  },
  "/konto-loeschen": {
    de: { title: "Konto löschen in App und Web", description: "So findest du die Funktion zur Kontolöschung in der NavoPass-App oder im Web. Informationen zu zugehörigen Daten und aktiven Abonnements." },
    en: { title: "Delete your account in the app or on the web", description: "Find the account deletion function in the NavoPass app or on the web, with information about associated data and active subscriptions." },
  },
  "/nutzungsbedingungen": {
    de: { title: "Nutzungsbedingungen", description: "Bedingungen für Registrierung, kostenlose und kostenpflichtige Nutzung, Tarife und Vertragsbeendigung bei NavoPass." },
    en: { title: "Terms of use", description: "Terms for registration, free and paid use, plans and ending a NavoPass contract." },
  },
  "/ratgeber": {
    de: { title: "Ratgeber für digitale Objekt- und Servicepässe", description: "Praxiswissen zu digitalen Objektpässen, QR-Code-Inventar, Wartungsplanung und digitalen Serviceberichten." },
    en: { title: "Guides to digital asset passes and service workflows", description: "Practical guidance on digital asset passes, QR code inventory, maintenance planning and digital service reports." },
  },
} as const;

type PublicMetadataPath = keyof typeof content;

export function publicPageMetadata(path: PublicMetadataPath, locale: Locale): Metadata {
  const { title, description } = content[path][locale];
  const alt = locale === "de" ? "NavoPass digitaler Objektpass" : "NavoPass digital asset pass";
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      type: "website",
      locale: locale === "de" ? "de_DE" : "en_GB",
      url: path,
      siteName: "NavoPass",
      title,
      description,
      images: [{ url: "/navopass-home.svg", alt }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: ["/navopass-home.svg"],
    },
  };
}
