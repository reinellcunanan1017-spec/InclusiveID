type VerificationChannel = "email" | "sms";

interface VerificationDelivery {
  channel: VerificationChannel;
  destination: string;
  secret: string;
  verificationUrl?: string;
}

export async function deliverVerification(
  delivery: VerificationDelivery
): Promise<void> {
  if (process.env.NODE_ENV !== "development") {
    throw new Error(
      "No production verification delivery provider is configured."
    );
  }

  if (delivery.channel === "email") {
    console.info("[DEV EMAIL VERIFICATION]", {
      destination: delivery.destination,
      verificationUrl: delivery.verificationUrl
    });

    return;
  }

  console.info("[DEV SMS VERIFICATION]", {
    destination: delivery.destination,
    otp: delivery.secret
  });
}