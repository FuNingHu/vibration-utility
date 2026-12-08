import {ComponentFixture, TestBed} from '@angular/core/testing';
import { VibrationUtilityAppComponent} from "./vibration-utility-app.component";
import {TranslateLoader, TranslateModule} from "@ngx-translate/core";
import { URPortalService } from '@universal-robots/ui-angular-components';
import {Observable, of} from "rxjs";

describe('VibrationUtilityAppComponent', () => {
  let fixture: ComponentFixture<VibrationUtilityAppComponent>;
  let component: VibrationUtilityAppComponent;

  beforeEach(() => {
    TestBed.configureTestingModule({
      declarations: [VibrationUtilityAppComponent],
      providers: [
        { provide: URPortalService, useValue: { open: () => ({ afterClose: of({ reason: 'CANCELLED' }) }) } },
      ],
      imports: [TranslateModule.forRoot({
        loader: {
          provide: TranslateLoader, useValue: {
            getTranslation(): Observable<Record<string, string>> {
              return of({});
            }
          }
        }
      })],
    }).compileComponents();

    fixture = TestBed.createComponent(VibrationUtilityAppComponent);
    component = fixture.componentInstance;
  });

  it('should create the component', () => {
    expect(component).toBeTruthy();
  });
});
