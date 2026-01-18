import { executeWithDetailedHandling } from "../helpers/execute_helper.js";
import Logger from "../utils/logger.js";
import ConfigurationManager from "../utils/config_manager.js";
import RequestBuilder from "../utils/request_builder.js";

const settings = ConfigurationManager.getAlgorithmSetting
const extension = settings.vinted_api_domain_extension

// Limit concurrent cookie fetch requests
let cookieFetchInProgress = false;

/**
 * Fetches the session cookie from the headers of the response to a GET request to the given URL.
 * @param {string} url
 * @returns {Promise<{cookie: string}>}
 * @throws {DetailedExecutionResultError}
 */
export async function fetchCookie() {
    // Wait if another cookie fetch is in progress
    while (cookieFetchInProgress) {
        await new Promise(resolve => setTimeout(resolve, 500)); // Wait 500ms before retrying
    }
    
    cookieFetchInProgress = true;
    
    try {
        return await executeWithDetailedHandling( async () => {
            const url = `https://www.vinted.${extension}`

            // Fetch cookie WITHOUT proxy (direct connection to avoid proxy header stripping)
            // Add small random delay to simulate human behavior
            await new Promise(resolve => setTimeout(resolve, Math.random() * 1000 + 500));
            
            const response = await RequestBuilder.get(url).send();

            Logger.debug(`Response headers keys: ${Object.keys(response.headers).join(', ')}`);
            
            if (response && response.headers['set-cookie']) {

                const cookies = response.headers['set-cookie'];
                Logger.debug(`Set-Cookie headers (${Array.isArray(cookies) ? cookies.length : 1} items):  ${Array.isArray(cookies) ? cookies[0] : cookies}`);
                
                // Handle both single cookie (string) and multiple cookies (array)
                const cookieArray = Array.isArray(cookies) ? cookies : [cookies];
                const vintedCookie = cookieArray.find(cookie => cookie && cookie.startsWith('access_token_web'));
                
                Logger.info(`Found vintedCookie: "${vintedCookie}"`);
                
                if (vintedCookie) {
                    const cookie = vintedCookie.split(';')[0];
                    Logger.info(`After split on semicolon: "${cookie}"`);
                    Logger.info(`Fetched cookie successfully: ${cookie.substring(0, 60)}...`);

                    return { cookie: cookie };
                } else {
                    throw new Error("Session cookie not found in the headers.");
                }
            }
            
            throw new Error("No cookies found in the headers.");
        });
    } finally {
        cookieFetchInProgress = false;
    }

}