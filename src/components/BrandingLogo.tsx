"use client";

import { useEnvContext } from "@app/hooks/useEnvContext";
import { useLicenseStatusContext } from "@app/hooks/useLicenseStatusContext";
import Image from "next/image";

type BrandingLogoProps = {
    logoPath?: string | null;
    width: number;
    height: number;
};

export default function BrandingLogo(props: BrandingLogoProps) {
    const { env } = useEnvContext();
    const { isUnlocked } = useLicenseStatusContext();

    // we use `img` tag here because the `logoPath` could be any URL
    // and next.js `Image` component only accepts a restricted number of domains
    if (props.logoPath) {
        return (
            <img
                src={props.logoPath}
                alt="Logo"
                width={props.width}
                height={props.height}
            />
        );
    }

    const lightPath =
        (isUnlocked() && env.branding.logo?.lightPath) ||
        "/logo/word_mark_black.png";
    const darkPath =
        (isUnlocked() && env.branding.logo?.darkPath) ||
        "/logo/word_mark_white.png";

    // Render both theme variants from the server so the logo paints straight
    // from the HTML instead of waiting for hydration to pick a theme; CSS
    // (the `dark` class set before first paint) decides which one shows.
    return (
        <>
            <Image
                src={lightPath}
                alt="Logo"
                width={props.width}
                height={props.height}
                loading="eager"
                className="dark:hidden"
            />
            <Image
                src={darkPath}
                alt="Logo"
                width={props.width}
                height={props.height}
                loading="eager"
                className="hidden dark:block"
            />
        </>
    );
}
