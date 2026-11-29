package cloud.lemonslice.sleepisle;

public record VisionConfig(boolean enabled, String baseUrl, String model, String apiKey,
                           Boolean jsonMode, boolean allowAuthenticated, Integer hourlyLimit) {
    public static VisionConfig empty() { return new VisionConfig(false,"","","",true,false,10); }
    public boolean configured() { return present(baseUrl) && present(model); }
    public int limit() { return hourlyLimit == null || hourlyLimit < 1 ? 10 : Math.min(100,hourlyLimit); }
    private static boolean present(String value) { return value != null && !value.isBlank(); }
}
