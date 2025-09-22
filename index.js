/**
 * This script sets up an incoming payment on a receiving wallet address,
 * and a quote on the sending wallet address (after getting grants for both of the resources).
 *
 * The final step is asking for an outgoing payment grant for the sending wallet address.
 * Since this needs user interaction, you will need to navigate to the URL, and accept the interactive grant.
 *
 * To start, please add the variables for configuring the client & the wallet addresses for the payment.
 */

import {
    createAuthenticatedClient,
    OpenPaymentsClientError,
    isFinalizedGrant,
} from "@interledger/open-payments";
import Readline from "readline";

(async () => {
    const client = await createAuthenticatedClient({
        walletAddressUrl: "https://ilp.interledger-test.dev/mvr-huron", // Make sure the wallet address starts with https:// (not $), and has no trailing slashes
        privateKey: "private.key",
        keyId: "68250bdc-23d8-4d5a-89fb-c850c1be3d9c",
    });

    const sendingWalletAddress = await client.walletAddress.get({
        url: "https://ilp.interledger-test.dev/bob-huron", // Make sure the wallet address starts with https:// (not $)
    });
    const receivingWalletAddress = await client.walletAddress.get({
        url: "https://ilp.interledger-test.dev/pesosmejicanoswey", // Make sure the wallet address starts with https:// (not $)
    });

    console.log(
        "Got wallet addresses. We will set up a payment between the sending and the receiving wallet address",
        { receivingWalletAddress, sendingWalletAddress }
    );

    const incomingPaymentGrant = await client.grant.request(
        {
            url: receivingWalletAddress.authServer,
        }, {
        access_token: {
            access: [
                {
                    type: "incoming-payment",
                    actions: ["create"],
                }
            ]
        }
    }
    );

    if (!isFinalizedGrant(incomingPaymentGrant)) {
        throw new Error(
            `The incoming payment grant should be finalized, but it is not. Please check the auth server at ${receivingWalletAddress.authServer}`
        );
    }

    console.log("Got incoming payment grant", { incomingPaymentGrant });

    const incomingPayment = await client.incomingPayment.create(
        {
            url: receivingWalletAddress.resourceServer,
            accessToken: incomingPaymentGrant.access_token.value,
        },
        {
            walletAddress: receivingWalletAddress.id,
            incomingAmount: {
                assetCode: receivingWalletAddress.assetCode,
                assetScale: receivingWalletAddress.assetScale,
                value: "1000",
            },    // 1000 units of the receiving wallet address asset (e.g. if assetScale is 2, this is 10.00)
        }
    );

    console.log("Created incoming payment", { incomingPayment });

    const quoteGrant = await client.grant.request(
        {
            url: receivingWalletAddress.authServer,
        },
        {
            access_token: {
                access: [
                    {
                        type: "quote",
                        actions: ["create"],
                    }
                ]
            }
        }
    );

    if (!isFinalizedGrant(quoteGrant)) {
        throw new Error(
            `The quote grant should be finalized, but it is not. Please check the auth server at ${sendingWalletAddress.authServer}`
        );
    }

    console.log("Got quote grant", { quoteGrant });

    const quote = await client.quote.create(
        {
            url: receivingWalletAddress.resourceServer,
            accessToken: quoteGrant.access_token.value,
        }, {
        walletAddress: sendingWalletAddress.id,
        receiver: incomingPayment.id,
        method: "ilp"
    }
    );

    console.log("Created quote", { quote });

    const outgoingPaymentGrant = await client.grant.request(
        {
            url: sendingWalletAddress.authServer,
        },
        {
            access_token: {
                access: [
                    {
                        type: "outgoing-payment",
                        actions: ["create"],
                        limits: {
                            debitAmount: quote.debitAmount
                        },
                        identifier: sendingWalletAddress.id
                    }
                ]
            },
            interact: {
                start: ["redirect"],
            },
        }
    );

    console.log("Got outgoing payment grant", { outgoingPaymentGrant });

    function askUser(query) {
        const rl = Readline.createInterface({
            input: process.stdin,
            output: process.stdout,
        });
        return new Promise(resolve =>
            rl.question(query, ans => {
                rl.close();
                resolve(ans);
            })
        );
    }

    // luego en tu flujo
    await askUser("Presione enter para continuar con el pago saliente (debe aceptar el grant en la web)...");

    const finalizedOutgoingPaymentGrant = await client.grant.continue({
        url: outgoingPaymentGrant.continue.uri,
        accessToken: outgoingPaymentGrant.continue.access_token.value,
    });

    if (!isFinalizedGrant(finalizedOutgoingPaymentGrant)) {
        throw new Error(
            `The outgoing payment grant should be finalized, but it is not. Please check the auth server at ${sendingWalletAddress.authServer}`
        );
    }

    const outgoingPayment = await client.outgoingPayment.create(
        {
            url: sendingWalletAddress.resourceServer,
            accessToken: finalizedOutgoingPaymentGrant.access_token.value,
        },
        {
            walletAddress: sendingWalletAddress.id,
            quoteId: quote.id,
        }
    );

    console.log("Created outgoing payment", { outgoingPayment });


})();