package org.boardlens.app;
import java.util.Arrays;
public class CoreCheck {
 public static void main(String[] args){
    assert CorePlan.parse("0-2,5,7-8").equals(Arrays.asList(0,1,2,5,7,8));
    CorePlan plan=new CorePlan(CorePlan.parse("0,3,4-5"),i->i==3?25:i==5?75:0);
    assert plan.threads==2 && plan.spec.equals("3:25,5:75");
    CorePlan auto=new CorePlan(CorePlan.available(),i->0);
    assert auto.threads==1 && auto.spec.isEmpty();
    System.out.println("Core mapping passed");
 }
}
