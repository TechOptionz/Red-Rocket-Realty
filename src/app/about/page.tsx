import type { Metadata } from "next";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import AboutClient from "./AboutClient";

export const metadata: Metadata = { title: "About", description: "Logan locals since 1988. Red Rocket Realty is Logan’s longest-serving and largest independent agency, committed to the property needs of Logan residents." };

export default function AboutPage() {
  return (
    <>
      <Header />
      <AboutClient />
      <Footer />
    </>
  );
}
