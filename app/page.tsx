"use client";

import React, { useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { GoogleIcon } from "@/components/ui/brand-icons";
import { signIn } from "next-auth/react";
import { useSharedSession } from "@/components/providers";
import { Button } from "@/components/ui/button";
import { WorklogBrandMark } from "@/components/ui/worklog-home-link";
import { toast } from "sonner";
import styles from "./page.module.css";

export default function Home() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { data: session, status } = useSharedSession();
  const [isMounted, setIsMounted] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIsMounted(true);
  }, []);

  // Handle OAuth errors
  useEffect(() => {
    const errorParam = searchParams.get("error");
    if (errorParam && isMounted) {
      const errorMessages: Record<
        string,
        { title: string; description: string }
      > = {
        AccessDenied: {
          title: "Access Denied",
          description:
            "Only users with @nu.edu.pk or @isb.nu.edu.pk email addresses can sign in.",
        },
        OAuthAccountNotLinked: {
          title: "Account Linking Error",
          description:
            "An account with this email already exists. Please sign in with the same method you used originally.",
        },
        OAuthSignin: {
          title: "OAuth Error",
          description: "Could not initiate authentication. Please try again.",
        },
        OAuthCallback: {
          title: "OAuth Error",
          description:
            "Authentication failed. Please make sure you're using the correct university email.",
        },
        default: {
          title: "Authentication Error",
          description: "An error occurred during sign in. Please try again.",
        },
      };

      const error = errorMessages[errorParam] || errorMessages.default;
      toast.error(error.title, {
        description: error.description,
        duration: 5000,
      });
    }
  }, [searchParams, isMounted]);

  // Redirect to home if already logged in
  useEffect(() => {
    if (status === "authenticated" && session) {
      router.push("/home");
    }
  }, [status, session, router]);

  const handleGoogleLogin = () => {
    setIsLoggingIn(true);
    signIn("google", { callbackUrl: "/home" });
  };

  // Prevent hydration mismatch by waiting for client mount
  if (!isMounted) {
    return (
      <div className={styles.container}>
        <div className={styles.blob1}></div>
        <div className={styles.blob2}></div>
      </div>
    );
  }

  // Handle loading state - show during login OR authentication
  if (status === "loading" || isLoggingIn) {
    return (
      <div className={styles.redirectContainer}>
        <WorklogBrandMark
          className={`${styles.brandMark} ${styles.redirectBrand}`}
          iconSize={52}
          textClassName={styles.redirectBrandText}
          iconPriority
        />
        <div className={styles.redirectSpinner} />
        <p className={styles.redirectText}>Signing in...</p>
      </div>
    );
  }

  // If already authenticated, show loading while redirecting
  if (status === "authenticated") {
    return (
      <div className={styles.redirectContainer}>
        <WorklogBrandMark
          className={`${styles.brandMark} ${styles.redirectBrand}`}
          iconSize={52}
          textClassName={styles.redirectBrandText}
          iconPriority
        />
        <div className={styles.redirectSpinner} />
        <p className={styles.redirectText}>Redirecting...</p>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      {/* Gradient Blobs */}
      <div className={styles.blob1}></div>
      <div className={styles.blob2}></div>

      <div className={styles.innerContainer}>
        {/* LEFT SIDE */}
        <div className={styles.left}>
          <WorklogBrandMark
            className={`${styles.brandMark} ${styles.brandHero}`}
            iconSize={92}
            textClassName={styles.brandHeroText}
            iconPriority
          />
          <div className={styles.tagline}>Track your projects like a pro</div>
        </div>

        {/* RIGHT SIDE: LOGIN CARD */}
        <div className={styles.card}>
          <h1 className={styles.oauthTitle}>Continue with Google</h1>
          <p className={styles.oauthSubtitle}>
            Use your @nu.edu.pk or @isb.nu.edu.pk account
          </p>

          <div className={styles.socialContainer}>
            <Button
              onClick={handleGoogleLogin}
              className={styles.socialButton}
              disabled={isLoggingIn}
              isLoading={isLoggingIn}
              aria-label="Sign in with Google"
            >
              <GoogleIcon size={20} />
              Google
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
