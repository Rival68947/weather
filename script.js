/* ==========================================================================
   JavaScript File - Skyflow Weather Dashboard (Open-Meteo Edition)
   Contains: API fetching, Geocoding search, WMO codes translation,
             local storage history, unit toggle, and light/dark theme toggles.
   No API keys are required as Open-Meteo is completely open and free.
   ========================================================================== */

// 1. Global State Variables
let currentCity = ""; // Remembers the currently searched city
let currentCountry = ""; // Remembers the country code
let currentUnit = "C";
let searchHistory = JSON.parse(localStorage.getItem("skyflow_keyless_history")) || [];

// ==========================================================================
// 2. App Initialization (Triggers when page loads)
// ==========================================================================
document.addEventListener("DOMContentLoaded", () => {
  // Set initial theme (dark by default)
  setupTheme();
  
  // Render search history buttons
  renderSearchHistory();

  // Setup button click events
  setupEventListeners();

  // Load weather for user current location, or fallback to default city London
  loadInitialLocation();
});

// Setup click handlers for all interactive buttons
function setupEventListeners() {
  const searchBtn = document.getElementById("search-btn");
  const cityInput = document.getElementById("city-input");
  const geoBtn = document.getElementById("geo-btn");
  const unitBtn = document.getElementById("unit-btn");
  const themeBtn = document.getElementById("theme-btn");

  // Search button click
  searchBtn.addEventListener("click", () => {
    performSearch();
  });

  // Enter key press in input field
  cityInput.addEventListener("keypress", (event) => {
    if (event.key === "Enter") {
      performSearch();
    }
  });

  // Geolocation button click
  geoBtn.addEventListener("click", () => {
    getUserLocation();
  });

  // Unit toggle button click (°C to °F)
  unitBtn.addEventListener("click", () => {
    toggleUnit();
  });

  // Light/Dark mode toggle button click
  themeBtn.addEventListener("click", () => {
    toggleTheme();
  });
}

// Set up default light/dark theme preference
function setupTheme() {
  const htmlElement = document.documentElement;
  const savedTheme = localStorage.getItem("skyflow_simple_theme") || "dark";
  htmlElement.setAttribute("data-theme", savedTheme);
}

// Detect user coordinates or load London as fallback
function loadInitialLocation() {
  if (navigator.geolocation) {
    navigator.geolocation.getCurrentPosition(
      (position) => {
        fetchWeatherByCoords(position.coords.latitude, position.coords.longitude);
      },
      (error) => {
        console.warn("Geolocation failed or denied. Loading default city London.", error);
        fetchWeatherByName("London");
      }
    );
  } else {
    fetchWeatherByName("London");
  }
}

// Triggered by search button or Enter key
function performSearch() {
  const cityInput = document.getElementById("city-input");
  const cityName = cityInput.value.trim();
  
  if (cityName === "") {
    alert("Please enter a city name first!");
    return;
  }
  
  fetchWeatherByName(cityName);
  cityInput.value = ""; // Clear input field
}

// ==========================================================================
// 3. API Fetching Functions (Handles Geocoding & Weather API)
// ==========================================================================

// Search for a city name to get its latitude and longitude (Geocoding API)
async function fetchWeatherByName(cityName) {
  showLoading(true);
  showError(false);

  try {
    // Open-Meteo Geocoding URL (No API keys required)
    const geocodeUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cityName)}&count=1&language=en&format=json`;
    const response = await fetch(geocodeUrl);
    
    if (!response.ok) {
      throw new Error("Geocoding service unavailable.");
    }

    const data = await response.json();

    // If results array is empty or missing, display error
    if (!data.results || data.results.length === 0) {
      showError(true, `City "${cityName}" not found. Please check spelling.`);
      showLoading(false);
      return;
    }

    // Extract details of the first matching city
    const location = data.results[0];
    const city = location.name;
    const country = location.country_code || location.country || "";
    
    // Fetch actual weather using coords
    await fetchWeatherByCoords(location.latitude, location.longitude, city, country);

  } catch (error) {
    console.error("Geocoding search failed:", error);
    showError(true, "Network connection issue. Please check your internet connection.");
    showLoading(false);
  }
}

// Fetch weather indices from Open-Meteo Forecast endpoint using coordinates
async function fetchWeatherByCoords(lat, lon, cityName = "", countryCode = "") {
  showLoading(true);
  showError(false);

  try {
    // Define parameter strings based on Celsius vs Fahrenheit
    const tempUnit = currentUnit === "F" ? "fahrenheit" : "celsius";
    const windUnit = currentUnit === "F" ? "mph" : "kmh";

    // Build Open-Meteo endpoint URL. Requests current conditions and daily forecasts
    const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,surface_pressure,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min&temperature_unit=${tempUnit}&wind_speed_unit=${windUnit}&timezone=auto`;
    
    const response = await fetch(weatherUrl);
    if (!response.ok) {
      throw new Error("Weather forecast service unavailable.");
    }

    const weatherData = await response.json();

    // If cityName was not passed, we perform simple reverse geocoding or set placeholder
    if (!cityName) {
      cityName = "Current Location";
      countryCode = "GPS";
    }

    // Save globally to remember active city
    currentCity = cityName;
    currentCountry = countryCode;

    // Update UI elements
    updateCurrentUI(weatherData, cityName, countryCode);
    updateForecastUI(weatherData);

    // Save city to history tags
    addToHistory(cityName);

  } catch (error) {
    console.error("Weather data download failed:", error);
    showError(true, "Could not retrieve weather data from Open-Meteo.");
  } finally {
    showLoading(false);
  }
}

// Uses HTML navigator location to grab GPS coordinates
function getUserLocation() {
  if (navigator.geolocation) {
    showLoading(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        fetchWeatherByCoords(position.coords.latitude, position.coords.longitude);
      },
      (error) => {
        showLoading(false);
        alert("Unable to retrieve coordinates: " + error.message);
      }
    );
  } else {
    alert("Geolocation is not supported by your browser.");
  }
}

// ==========================================================================
// 4. DOM Manipulation Functions (Renders stats on page)
// ==========================================================================

// Updates main panel displaying current statistics
function updateCurrentUI(data, city, country) {
  const cityCountry = document.getElementById("city-country");
  const dateTime = document.getElementById("date-time");
  const temperature = document.getElementById("temperature");
  const weatherEmoji = document.getElementById("weather-emoji");
  const weatherDesc = document.getElementById("weather-desc");
  const tempHighLow = document.getElementById("temp-high-low");
  const feelsLike = document.getElementById("feels-like");
  const humidity = document.getElementById("humidity");
  const windSpeed = document.getElementById("wind-speed");
  const pressure = document.getElementById("pressure");

  // Format current date and time
  const options = { weekday: 'long', hour: '2-digit', minute: '2-digit', hour12: true };
  const formattedDate = new Date().toLocaleDateString('en-US', options);

  // Translate WMO weather code (e.g. Code 0 is Clear sky, 95 is thunderstorm)
  const codeDetails = translateWMOCode(data.current.weather_code);

  // Set text values
  cityCountry.textContent = `${city}, ${country.toUpperCase()}`;
  dateTime.textContent = formattedDate;
  temperature.textContent = Math.round(data.current.temperature_2m);
  weatherEmoji.textContent = codeDetails.emoji;
  weatherDesc.textContent = codeDetails.description;
  
  // Daily index 0 represents current day's min/max
  const dailyMax = Math.round(data.daily.temperature_2m_max[0]);
  const dailyMin = Math.round(data.daily.temperature_2m_min[0]);
  tempHighLow.textContent = `H: ${dailyMax}° L: ${dailyMin}°`;

  // Secondary sub-details
  feelsLike.textContent = `${Math.round(data.current.apparent_temperature)}°`;
  humidity.textContent = `${data.current.relative_humidity_2m}%`;
  pressure.textContent = `${Math.round(data.current.surface_pressure)} hPa`;
  
  const speedUnit = currentUnit === "C" ? "km/h" : "mph";
  windSpeed.textContent = `${Math.round(data.current.wind_speed_10m)} ${speedUnit}`;

  // Update dynamic gradient backgrounds
  updateAppBackground(codeDetails.class);
}

// Updates 5 cards of forecast
function updateForecastUI(data) {
  const forecastGrid = document.getElementById("forecast-grid");
  forecastGrid.innerHTML = ""; // Clear existing cards

  // Open-Meteo returns daily forecasts as parallel arrays: daily.time, daily.weather_code, etc.
  // Loop starts from index 1 (tomorrow) to index 5 (5 days out)
  for (let i = 1; i <= 5; i++) {
    const timeStr = data.daily.time[i];
    const wmoCode = data.daily.weather_code[i];
    const tempMax = Math.round(data.daily.temperature_2m_max[i]);
    const tempMin = Math.round(data.daily.temperature_2m_min[i]);

    // Format forecast day name
    const dateObj = new Date(timeStr + "T00:00:00"); // Adds T00:00:00 to avoid local timezone offsets
    const dayName = dateObj.toLocaleDateString("en-US", { weekday: "short" });
    const dateNum = dateObj.toLocaleDateString("en-US", { month: "short", day: "numeric" });

    // Translate WMO code details
    const codeDetails = translateWMOCode(wmoCode);

    // Create daily card
    const card = document.createElement("div");
    card.className = "forecast-card";
    card.innerHTML = `
      <div class="forecast-day">${dayName}</div>
      <div class="forecast-date">${dateNum}</div>
      <span class="forecast-emoji">${codeDetails.emoji}</span>
      <div class="forecast-desc">${codeDetails.description}</div>
      <div class="forecast-temps">
        <span class="max">${tempMax}°</span>
        <span class="min">${tempMin}°</span>
      </div>
    `;
    forecastGrid.appendChild(card);
  }
}

// Changes backgrounds dynamically using simple body classes
function updateAppBackground(weatherClass) {
  const bg = document.getElementById("app-background");
  
  // Clear previous weather classes
  bg.className = "app-background";

  // Check if it is currently night (from 7 PM to 6 AM)
  const currentHour = new Date().getHours();
  const isNight = (currentHour >= 19 || currentHour < 6);

  if (isNight) {
    bg.classList.add("night");
    return;
  }

  // Otherwise apply the weather gradient class
  bg.classList.add(weatherClass);
}

// Helper to show/hide loading screen
function showLoading(isLoading) {
  const loading = document.getElementById("loading");
  const dashboard = document.getElementById("weather-dashboard");
  
  if (isLoading) {
    loading.classList.remove("hidden");
    dashboard.classList.add("hidden");
    showError(false);
  } else {
    loading.classList.add("hidden");
  }
}

// Helper to show/hide error alerts
function showError(hasError, message = "") {
  const error = document.getElementById("error");
  const dashboard = document.getElementById("weather-dashboard");
  
  if (hasError) {
    error.textContent = message;
    error.classList.remove("hidden");
    dashboard.classList.add("hidden");
  } else {
    error.classList.add("hidden");
    dashboard.classList.remove("hidden");
  }
}

// ==========================================================================
// 5. Utility Functions (Translators, Units, Themes, Local Storage)
// ==========================================================================

// Translate WMO Weather Interpretation Codes to readable descriptions and Emojis
// Documentation: https://open-meteo.com/en/docs
function translateWMOCode(code) {
  switch (code) {
    case 0:
      return { description: "Clear Sky", emoji: "☀️", class: "sunny" };
    case 1:
      return { description: "Mainly Clear", emoji: "🌤️", class: "sunny" };
    case 2:
      return { description: "Partly Cloudy", emoji: "⛅", class: "clouds" };
    case 3:
      return { description: "Overcast", emoji: "☁️", class: "clouds" };
    case 45:
    case 48:
      return { description: "Foggy", emoji: "🌫️", class: "clouds" };
    case 51:
    case 53:
    case 55:
      return { description: "Drizzle", emoji: "🌦️", class: "rainy" };
    case 61:
      return { description: "Light Rain", emoji: "🌧️", class: "rainy" };
    case 63:
      return { description: "Moderate Rain", emoji: "🌧️", class: "rainy" };
    case 65:
      return { description: "Heavy Rain", emoji: "🌧️", class: "rainy" };
    case 71:
    case 73:
    case 75:
      return { description: "Snow Fall", emoji: "❄️", class: "snowy" };
    case 77:
      return { description: "Snow Grains", emoji: "❄️", class: "snowy" };
    case 80:
    case 81:
    case 82:
      return { description: "Rain Showers", emoji: "🌧️", class: "rainy" };
    case 85:
    case 86:
      return { description: "Snow Showers", emoji: "❄️", class: "snowy" };
    case 95:
      return { description: "Thunderstorm", emoji: "⛈️", class: "thunderstorm" };
    case 96:
    case 99:
      return { description: "Storm with Hail", emoji: "⛈️", class: "thunderstorm" };
    default:
      return { description: "Unknown Weather", emoji: "✨", class: "sunny" };
  }
}

// Toggles active metric/imperial systems and triggers refetch
function toggleUnit() {
  const unitBtn = document.getElementById("unit-btn");
  
  if (currentUnit === "C") {
    currentUnit = "F";
    unitBtn.textContent = "°F";
  } else {
    currentUnit = "C";
    unitBtn.textContent = "°C";
  }
  
  // Re-fetch using coordinates of the active city to apply units parameter
  if (currentCity !== "") {
    fetchWeatherByName(currentCity);
  }
}

// Simple dark/light attribute toggling
function toggleTheme() {
  const htmlElement = document.documentElement;
  const currentTheme = htmlElement.getAttribute("data-theme");
  const newTheme = currentTheme === "dark" ? "light" : "dark";
  
  htmlElement.setAttribute("data-theme", newTheme);
  localStorage.setItem("skyflow_simple_theme", newTheme);
}

// Add city to local storage array (maintains 5 items maximum)
function addToHistory(city) {
  // Clear duplicates
  searchHistory = searchHistory.filter(item => item.toLowerCase() !== city.toLowerCase());
  
  // Add to start of array
  searchHistory.unshift(city);
  
  // Limit to 5 elements
  searchHistory = searchHistory.slice(0, 5);
  
  // Save to localStorage
  localStorage.setItem("skyflow_keyless_history", JSON.stringify(searchHistory));
  
  // Re-render buttons
  renderSearchHistory();
}

// Generate clickable history button tags
function renderSearchHistory() {
  const container = document.getElementById("recent-searches");
  container.innerHTML = ""; // Clear container

  searchHistory.forEach(city => {
    const btn = document.createElement("button");
    btn.className = "history-btn";
    btn.textContent = city;
    
    // Clicking history button queries city weather
    btn.addEventListener("click", () => {
      fetchWeatherByName(city);
    });
    
    container.appendChild(btn);
  });
}
