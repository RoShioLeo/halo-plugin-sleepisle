package cloud.lemonslice.sleepisle;

public record CalendarConfig(Boolean enabled, Boolean useAi, Integer refreshHours,
                             String model, String extraUrls) {
    public static CalendarConfig defaults(){return new CalendarConfig(true,true,6,"","");}
    public boolean active(){return !Boolean.FALSE.equals(enabled);}
    public boolean ai(){return !Boolean.FALSE.equals(useAi);}
    public int hours(){return refreshHours==null?6:Math.max(1,Math.min(24,refreshHours));}
    public String signature(){return active()+":"+ai()+":"+hours()+":"+safe(model)+":"+safe(extraUrls);}
    private static String safe(String value){return value==null?"":value.trim();}
}
